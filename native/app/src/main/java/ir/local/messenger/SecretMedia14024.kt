package ir.local.messenger

import android.content.Context
import android.util.Base64
import org.json.JSONObject
import java.io.File
import java.io.InputStream
import java.security.SecureRandom
import java.util.concurrent.ConcurrentHashMap
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/** Wire-compatible with web AES-256-GCM: 12-byte IV || ciphertext || 16-byte tag.
 * Keys and descriptive metadata travel only inside the E2E1 message envelope.
 * A decoded file is never returned until its authentication tag has verified.
 */
object SecretMedia14024 {
    private data class Chat(val secret:Boolean,val active:Boolean,val peer:String)
    private data class Item(val owner:String,val chatId:String,val descriptor:JSONObject)
    private val chats=ConcurrentHashMap<String,Chat>()
    private val uploads=ConcurrentHashMap<String,JSONObject>()
    private val items=ConcurrentHashMap<String,Item>()
    private fun owner()=MediaSettings.scope()
    private fun key(chatId:String)=owner()+":"+chatId
    private fun random(n:Int)=ByteArray(n).also{SecureRandom().nextBytes(it)}
    private fun b64(v:ByteArray)=Base64.encodeToString(v,Base64.NO_WRAP or Base64.URL_SAFE or Base64.NO_PADDING)
    private fun unb64(v:String)=Base64.decode(v,Base64.NO_WRAP or Base64.URL_SAFE)
    private fun cipher(mode:Int,k:ByteArray,iv:ByteArray)=Cipher.getInstance("AES/GCM/NoPadding").apply {
        init(mode,SecretKeySpec(k,"AES"),GCMParameterSpec(128,iv));updateAAD("mrx-file-1".toByteArray(Charsets.UTF_8))
    }
    fun register(chat:JSONObject) {
        val id=chat.optString("id");if(id.isBlank())return
        chats[key(id)]=Chat(chat.optBoolean("secret"),chat.optString("secretState")=="active",chat.optJSONObject("peer")?.optString("id")?:"")
    }
    fun upload(ctx:Context,chatId:String,input:InputStream,name:String,progress:((Int)->Unit)?):JSONObject {
        val scope=owner();val chat=chats[key(chatId)]?:throw IllegalStateException("Chat information is not loaded")
        check(chat.secret&&chat.active){"Secret chat is awaiting device acceptance"}
        val k=random(32);val iv=random(12);val enc=cipher(Cipher.ENCRYPT_MODE,k,iv)
        val tmp=File.createTempFile("sealed-",".bin",ctx.cacheDir)
        var plainBytes=0L
        try {
            input.use{src->tmp.outputStream().use{out->
                out.write(iv);val buf=ByteArray(65536)
                while(true){val n=src.read(buf);if(n<0)break;if(n==0)continue
                    check(scope==owner()){ "Account changed" };plainBytes+=n
                    check(plainBytes<=512L*1024L*1024L){"Encrypted attachment exceeds 512 MB"}
                    enc.update(buf,0,n)?.let{out.write(it)}
                };out.write(enc.doFinal())
            }}
            check(scope==owner()){ "Account changed" }
            val up=Api.uploadStream(tmp.inputStream(),tmp.length(),"sec.bin",progress)
            check(scope==owner()){ "Account changed" }
            val url=up.getString("url")
            val desc=JSONObject().put("k",b64(k)).put("u",url).put("s",tmp.length()).put("name",name).put("size",plainBytes)
            uploads[scope+":"+url]=desc
            return up
        } finally {tmp.delete();k.fill(0)}
    }
    /** Called before every send/edit. Rejects unsupported plaintext secret payloads before network IO. */
    fun prepare(path:String,body:JSONObject?):JSONObject? {
        if(body==null||path.substringBefore('?') !in setOf("messages","edit","messages/edit"))return body
        val cid=body.optString("chatId");if(cid.isBlank())return body
        var chat=chats[key(cid)]
        if(chat==null){val result=Api.chatFull(cid);register(result.optJSONObject("chat")?:result);chat=chats[key(cid)]}
        if(chat?.secret!=true)return body
        check(chat.active&&chat.peer.isNotBlank()){ "Secret chat is awaiting device acceptance" }
        check(!body.has("poll")&&!body.has("fwdFrom")&&!body.has("scheduleAt")){"Polls, forwarding and cloud scheduling are unavailable in device-bound secret chats"}
        val wire=JSONObject(body.toString());var text=body.optString("text")
        val md=body.optJSONObject("media")
        if(md!=null){
            val raw=uploads[owner()+":"+md.optString("url")]?:throw IllegalStateException("Choose a local attachment to send it encrypted")
            val d=JSONObject(raw.toString());val kind=md.optString("kind","file")
            d.put("kind",kind).put("w",md.optInt("width")).put("h",md.optInt("height"))
                .put("sp",md.optBoolean("spoiler")).put("once",md.optBoolean("once")).put("ttl",md.optInt("ttl"))
                .put("duration",md.optInt("duration"))
            val ext=d.optString("name").substringAfterLast('.',"").lowercase()
            val mime=android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext)
                ?: when(kind){"voice","audio"->"audio/mp4";"video","video_note"->"video/mp4";"gif"->"image/gif";else->"application/octet-stream"}
            d.put("type",mime)
            text=JSONObject().put("t",text).put("m",d).toString()
            wire.put("media",JSONObject().put("url",d.getString("u")).put("kind","file").put("name","sec.bin").put("size",d.getLong("s")).put("once",d.optBoolean("once")).put("ttl",d.optInt("ttl")))
        }
        if(!E2E.isPair(text))text=E2E.sealText(Store.app,cid,chat.peer,text)
        wire.put("text",text);return wire
    }
    fun unpack(ctx:Context,chatId:String,plain:String):Pair<String,JSONObject?> {
        if(!plain.startsWith("{"))return Pair(plain,null)
        return try {
            val p=JSONObject(plain);val d=p.optJSONObject("m")?:return Pair(plain,null)
            if(unb64(d.optString("k")).size!=32||d.optString("u").isBlank())return Pair(plain,null)
            val url="secret://"+owner()+"/"+MediaSettings.digest(chatId)+"/"+MediaSettings.digest(d.getString("u"))
            items[url]=Item(owner(),chatId,JSONObject(d.toString()))
            val media=JSONObject().put("url",url).put("kind",d.optString("kind","file")).put("name",d.optString("name","file"))
                .put("size",d.optLong("size")).put("width",d.optInt("w")).put("height",d.optInt("h"))
                .put("spoiler",d.optBoolean("sp")).put("once",d.optBoolean("once")).put("ttl",d.optInt("ttl")).put("duration",d.optInt("duration"))
            Pair(p.optString("t"),media)
        }catch(_:Exception){Pair(plain,null)}
    }
    private fun destination(ctx:Context,url:String):File? {
        val item=items[url]?:return null;if(item.owner!=owner())return null
        val ext=item.descriptor.optString("name").substringAfterLast('.',"bin").lowercase().filter{it in 'a'..'z'||it in '0'..'9'}.take(8).ifBlank{"bin"}
        return File(ctx.cacheDir,"secret-media/"+item.owner+"/"+MediaSettings.digest(item.chatId)+"/"+MediaSettings.digest(url)+"."+ext)
    }
    fun cached(ctx:Context,url:String):File?=destination(ctx,url)?.takeIf{it.isFile&&it.length()>0}
    @Synchronized fun fileFor(ctx:Context,url:String):File? {
        val item=items[url]?:return null;if(item.owner!=owner())return null
        cached(ctx,url)?.let{return it}
        val target=destination(ctx,url)?:return null;target.parentFile?.mkdirs()
        val tmp=File(target.path+".part");val d=item.descriptor
        return try {
            val encrypted=MediaHttp.fileFor(ctx,d.getString("u"),null,512L*1024L*1024L+28L)?:return null
            check(d.optLong("s",0L)<=0L||encrypted.length()==d.getLong("s")){"Incomplete encrypted media"}
            val k=unb64(d.getString("k"))
            try {encrypted.inputStream().use{src->
                val iv=ByteArray(12);var n=0;while(n<12){val got=src.read(iv,n,12-n);check(got>0);n+=got}
                val dec=cipher(Cipher.DECRYPT_MODE,k,iv)
                tmp.outputStream().use{out->val buf=ByteArray(65536)
                    while(true){val got=src.read(buf);if(got<0)break;if(got==0)continue
                        check(item.owner==owner()&&items[url]===item){"Secret chat closed"}
                        dec.update(buf,0,got)?.let{out.write(it)}
                    };out.write(dec.doFinal())
                }
            }}finally{k.fill(0)}
            check(item.owner==owner()&&items[url]===item)
            check(tmp.renameTo(target));target
        }catch(_:Exception){tmp.delete();null}
    }
    fun forget(ctx:Context,url:String){destination(ctx,url)?.let{it.delete();File(it.path+".part").delete()};items.remove(url)}
    fun purge(ctx:Context,chatId:String){
        val scope=owner();items.entries.filter{it.value.owner==scope&&it.value.chatId==chatId}.forEach{forget(ctx,it.key)}
        File(ctx.cacheDir,"secret-media/"+scope+"/"+MediaSettings.digest(chatId)).deleteRecursively();chats.remove(key(chatId))
    }
}
