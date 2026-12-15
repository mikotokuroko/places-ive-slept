/** PNG iTXt is a standard UTF-8 text chunk. Keep the original pixels and
 * include the sources and license in the file even when viewed offline. */
function textChunk(label: string, content: string) {
  const data=new TextEncoder().encode('iTXt'+label+'\0\0\0\0\0'+content)
  let crc=0xffffffff
  for (const byte of data) {
    crc^=byte
    for (let bit=0;bit<8;bit++) crc=(crc>>>1)^((crc&1) ? 0xedb88320 : 0)
  }
  const chunk=new Uint8Array(data.length+8)
  const view=new DataView(chunk.buffer)
  view.setUint32(0,data.length-4)
  chunk.set(data,4)
  view.setUint32(chunk.length-4,(crc^0xffffffff)>>>0)
  return chunk
}

export const repository='mikotokuroko/places-ive-slept'

export function creditedPNG(png:Blob,credits:string) {
  // Canvas emits a valid PNG. Insert text immediately before its 12-byte IEND.
  return new Blob([png.slice(0,-12),
    textChunk('Source','https://github.com/'+repository),
    textChunk('Copyright',credits),
    png.slice(-12),
  ],{type:'image/png'})
}
