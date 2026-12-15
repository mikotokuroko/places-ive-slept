import { blankJournal, Journal, photoIds } from './journal.ts'
import type { JournalData, JournalStorage } from './journal.ts'
import type { Atlas } from './atlas.ts'

const utf8 = new TextEncoder()
const check = 'l76JmdcQIDekyRKAU0bIOFOu4x89+0paFP+736lEnF0='

interface Envelope { iv: Uint8Array<ArrayBuffer>; cipher: ArrayBuffer }
interface Header extends Envelope {
  version: 1
  salt: Uint8Array<ArrayBuffer>
  revision: number
}

async function material(code: string) {
  return crypto.subtle.importKey('raw',utf8.encode(code),'PBKDF2',false,['deriveBits','deriveKey'])
}
function derive(salt: Uint8Array<ArrayBuffer>) {
  return {name:'PBKDF2',salt,iterations:310000,hash:'SHA-256'}
}

/** A local UI gate. Anyone with the shared passcode and this browser profile
 * can open the records. The PIN and derived keys are never written to disk. */
export async function verify(code: string) {
  const key=await material(code)
  const bytes=await crypto.subtle.deriveBits(derive(utf8.encode('atlas-view-gate-1')),key,256)
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))===check ? key : undefined
}

function database(): Promise<IDBDatabase | undefined> {
  return new Promise(resolve=>{
    try {
      const request=indexedDB.open('atlas-local-entries',1)
      request.onupgradeneeded=()=>request.result.createObjectStore('records')
      request.onerror=()=>resolve(undefined)
      request.onblocked=()=>resolve(undefined)
      request.onsuccess=()=>{
        request.result.onversionchange=()=>request.result.close()
        resolve(request.result)
      }
    } catch { resolve(undefined) }
  })
}

function read<T>(db: IDBDatabase, id: string): Promise<T | undefined> {
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('records')
    const request=tx.objectStore('records').get(id)
    tx.oncomplete=()=>resolve(request.result)
    tx.onabort=()=>reject(tx.error)
  })
}

/** Encrypt the small ledger and each photo separately. A change to a counter
 * never requires reading, decoding, or encrypting an existing photo again. */
class Vault implements JournalStorage {
  private db: IDBDatabase
  private key: CryptoKey
  private salt: Uint8Array<ArrayBuffer>
  private revision: number
  private pictures = new Set<string>()
  private readonly id: string

  private constructor(db: IDBDatabase,id: string,key: CryptoKey,salt: Uint8Array<ArrayBuffer>,revision: number) {
    this.db=db
    this.id=id
    this.key=key
    this.salt=salt
    this.revision=revision
  }

  static async open(plain:CryptoKey,atlas:Atlas) {
    const db=await database()
    if (!db) return new Journal(atlas)
    try {
      const id='ledger/'+atlas.definition.id
      const header=await read<Header>(db,id)
      if (header && header.version!==1) throw new Error('Unsupported journal version')
      const salt=header?.salt ?? crypto.getRandomValues(new Uint8Array(16))
      const key=await crypto.subtle.deriveKey(derive(salt),plain,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
      const vault=new Vault(db,id,key,salt,header?.revision ?? 0)
      const data:JournalData=header
        ? JSON.parse(new TextDecoder().decode(await vault.decode(header,id)))
        : blankJournal()
      if (data.version!==1) throw new Error('Unsupported ledger')
      vault.pictures=photoIds(data)
      return new Journal(atlas,vault,data)
    } catch (error) {
      db.close()
      throw error
    }
  }

  private async encode(value:ArrayBuffer,id:string):Promise<Envelope> {
    const iv=crypto.getRandomValues(new Uint8Array(12))
    const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:utf8.encode(id)},this.key,value)
    return {iv,cipher}
  }

  private decode({iv,cipher}:Envelope,id:string) {
    return crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:utf8.encode(id)},this.key,cipher)
  }

  async photo(id:string) {
    const image=await read<Envelope>(this.db,id)
    if (!image) throw new Error('Missing photo')
    return new Blob([await this.decode(image,id)],{type:'image/jpeg'})
  }

  async write(data: JournalData,additions: Map<string,Blob>) {
    const needed=photoIds(data)
    const fresh=new Map<string,Envelope>()
    for (const id of needed) {
      if (this.pictures.has(id)) continue
      const image=additions.get(id)
      if (!image) throw new Error('Missing new photo')
      fresh.set(id,await this.encode(await image.arrayBuffer(),id))
    }
    const header:Header={
      ...await this.encode(utf8.encode(JSON.stringify(data)).buffer,this.id),
      salt:this.salt,version:1,revision:this.revision+1,
    }
    await new Promise<void>((resolve,reject)=>{
      const tx=this.db.transaction('records','readwrite')
      const records=tx.objectStore('records')
      const current=records.get(this.id)
      current.onsuccess=()=>{
        // Compare inside the write transaction. A stale tab cannot replace
        // another tab's newer edits or resurrect records after a reset.
        if ((current.result?.revision ?? 0)!==this.revision) {
          reject(new DOMException('Reopen to load changes','ConflictError'))
          tx.abort()
          return
        }
        records.put(header,this.id)
        for (const id of this.pictures) if (!needed.has(id)) records.delete(id)
        fresh.forEach((value,id)=>records.put(value,id))
      }
      tx.oncomplete=()=>resolve()
      tx.onabort=()=>reject(tx.error)
    })
    this.revision=header.revision
    this.pictures=needed
  }
  close() { this.db.close() }
}

export async function unlock(code: string,atlas:Atlas) {
  const key=await verify(code)
  if (key) return Vault.open(key,atlas)
}
