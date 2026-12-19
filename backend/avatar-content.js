const { imageSize } = require('image-size');
const { HttpError } = require('./middleware/errors');

const MAX_BYTES = 512 * 1024;
const MAX_DIMENSION = 1024;
const MAX_PIXELS = 1024 * 1024;
const pngHead = Buffer.from('89504e470d0a1a0a', 'hex');
const pngEnd = Buffer.from('0000000049454e44ae426082', 'hex');
const imageError = () => new HttpError(415, 'INVALID_AVATAR_TYPE', 'Upload a valid static PNG, JPEG or WebP image.');
function chunks(buffer, start, endian, visit) {
  let offset = start;
  while (offset + (endian==='BE'?12:8) <= buffer.length) {
    const isPng = endian==='BE';
    const len = isPng?buffer.readUInt32BE(offset):buffer.readUInt32LE(offset+4);
    const name = buffer.toString('ascii',offset+(isPng?4:0),offset+(isPng?8:4));
    const end=offset+(isPng?12:8)+len+(isPng?0:len%2);
    if (end>buffer.length || visit(name,offset,len)===false) return false;
    offset=end;
  }
  return offset===buffer.length;
}
function typeOf(buffer) {
  if (buffer.length >= 45 && buffer.subarray(0,8).equals(pngHead) &&
      buffer.readUInt32BE(8) === 13 && buffer.subarray(12,16).toString() === 'IHDR' &&
      buffer.subarray(-12).equals(pngEnd)) {
    let data=false;
    const valid=chunks(buffer,8,'BE',name=>{
      if (name==='IDAT') data=true;
      return !['acTL','fcTL','fdAT'].includes(name);
    });
    if (valid && data) return 'image/png';
  }
  if (buffer.length >= 12 && buffer.subarray(0,3).equals(Buffer.from([0xff,0xd8,0xff])) &&
      buffer.subarray(-2).equals(Buffer.from([0xff,0xd9]))) return 'image/jpeg';
  if (buffer.length >= 20 && buffer.subarray(0,4).toString() === 'RIFF' &&
      buffer.subarray(8,12).toString() === 'WEBP' && buffer.readUInt32LE(4) === buffer.length - 8 &&
      ['VP8 ', 'VP8L', 'VP8X'].includes(buffer.subarray(12,16).toString())) return 'image/webp';
  return null;
}
function checkWebp(buffer, dimensions) {
  let pixelsSeen=false;
  const valid=chunks(buffer,12,'LE',(tag,offset,len)=>{
    if (tag==='ANIM' || tag==='ANMF' || (tag==='VP8X' && (len!==10 || (buffer[offset+8]&2)))) return false;
    if (!['VP8 ','VP8L'].includes(tag)) return true;
    if (pixelsSeen || len<5) return false;
    pixelsSeen=true;
    // Check the frame header too; an extended canvas cannot mask an oversized frame.
    const end=offset+8+len+(len%2);
    const header=Buffer.from('RIFF0000WEBP');
    header.writeUInt32LE(4+end-offset,4);
    const frame=imageSize(Buffer.concat([header,buffer.subarray(offset,end)]));
    return dimensions.width===frame.width && dimensions.height===frame.height;
  });
  if (!valid || !pixelsSeen) throw imageError();
}
function validatedImage(file) {
  if (!file?.buffer?.length) throw new HttpError(400, 'AVATAR_REQUIRED', 'Choose an avatar image.');
  const bytes=file.buffer;
  if (bytes.length>MAX_BYTES) throw new HttpError(413,'AVATAR_TOO_LARGE','Avatar image must be at most 512 KiB.');
  const detected = typeOf(bytes);
  if (!detected || detected !== file.mimetype) throw imageError();
  try {
    const dimensions = imageSize(bytes);
    const { width, height } = dimensions;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width<1 || height<1) throw imageError();
    if (width>MAX_DIMENSION || height>MAX_DIMENSION || width*height>MAX_PIXELS) {
      throw new HttpError(422,'AVATAR_DIMENSIONS','Choose an avatar at most 1024 × 1024 pixels.');
    }
    if(detected==='image/webp') checkWebp(bytes,dimensions);
  } catch (error) {
    if(error instanceof HttpError) throw error;
    throw imageError();
  }
  return { bytes, mediaType: detected };
}
module.exports = { MAX_BYTES, MAX_DIMENSION, validatedImage, typeOf };
