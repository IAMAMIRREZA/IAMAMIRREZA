package ir.local.messenger

import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
import android.media.MediaPlayer
import android.widget.LinearLayout
import android.widget.SeekBar
import android.widget.TextView
import android.widget.Button
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.nio.ByteBuffer

/** Foreground pre-send review. AAC cuts align to audio packet boundaries (not video keyframes). */
object VoiceReview14024 {
    private fun trim(source:File,out:File,startMs:Long,endMs:Long) {
        val extractor=MediaExtractor();var muxer:MediaMuxer?=null;var begun=false;var complete=false
        try {
            extractor.setDataSource(source.path)
            val track=(0 until extractor.trackCount).firstOrNull{extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("audio/")==true}
                ?:throw IllegalStateException("Audio track missing")
            val format=extractor.getTrackFormat(track);extractor.selectTrack(track)
            extractor.seekTo(startMs*1000,MediaExtractor.SEEK_TO_PREVIOUS_SYNC)
            val writer=MediaMuxer(out.path,MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);muxer=writer
            val dst=writer.addTrack(format);writer.start();begun=true
            val capacity=if(format.containsKey(MediaFormat.KEY_MAX_INPUT_SIZE))format.getInteger(MediaFormat.KEY_MAX_INPUT_SIZE).coerceAtLeast(65536) else 65536
            val buf=ByteBuffer.allocate(capacity);val info=MediaCodec.BufferInfo();var first=-1L
            while(true){
                val time=extractor.sampleTime;if(time<0||time>=endMs*1000)break
                if(time<startMs*1000){if(!extractor.advance())break;continue}
                buf.clear();val size=extractor.readSampleData(buf,0);if(size<0)break
                if(first<0)first=time
                info.set(0,size,time-first,extractor.sampleFlags)
                writer.writeSampleData(dst,buf,info);if(!extractor.advance())break
            }
            check(first>=0){"Selected audio range is empty"};writer.stop();begun=false;complete=true
        } finally {
            if(begun)try{muxer?.stop()}catch(_:Exception){}
            try{muxer?.release()}catch(_:Exception){};extractor.release();if(!complete)out.delete()
        }
    }
    fun show(activity:AppCompatActivity,file:File,durationMs:Long,onSend:(File,Int)->Unit) {
        val scope=Notice.scope();val d=activity.resources.displayMetrics.density
        fun text(en:String,fa:String)=NativeMediaText.text(activity,en,fa)
        val box=LinearLayout(activity).apply{orientation=LinearLayout.VERTICAL;setPadding((22*d).toInt(),(12*d).toInt(),(22*d).toInt(),(12*d).toInt())}
        val range=TextView(activity).apply{textSize=16f}
        val start=SeekBar(activity).apply{max=durationMs.toInt();contentDescription=text("Trim start","ابتدای برش")}
        val end=SeekBar(activity).apply{max=durationMs.toInt();progress=max;contentDescription=text("Trim end","انتهای برش")}
        var lo=0L;var hi=durationMs;var sent=false;var working=false
        val play=Button(activity).apply{this.text=text("Play / pause selection","پخش / توقف محدوده")}
        box.addView(range);box.addView(start);box.addView(end);box.addView(play)
        fun repaint(){range.text=String.format(java.util.Locale.ROOT,"%.1f s — %.1f s",lo/1000.0,hi/1000.0)}
        val player=MediaPlayer();var prepared=false
        val handler=android.os.Handler(android.os.Looper.getMainLooper())
        val tick=object:Runnable{override fun run(){if(PreparedPlayers.isPlaying(player)&&PreparedPlayers.position(player)>=hi){PreparedPlayers.pause(player);PreparedPlayers.seek(player,lo.toInt())};handler.postDelayed(this,100)}}
        val listener=object:SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(bar:SeekBar?,value:Int,user:Boolean){if(!user)return
                if(bar===start){lo=value.toLong().coerceAtMost((hi-500).coerceAtLeast(0));start.progress=lo.toInt()}
                else{hi=value.toLong().coerceAtLeast((lo+500).coerceAtMost(durationMs));end.progress=hi.toInt()}
                PreparedPlayers.pause(player);PreparedPlayers.seek(player,lo.toInt());repaint()
            }
            override fun onStartTrackingTouch(bar:SeekBar?){}
            override fun onStopTrackingTouch(bar:SeekBar?){}
        }
        start.setOnSeekBarChangeListener(listener);end.setOnSeekBarChangeListener(listener);repaint()
        player.setOnPreparedListener{p->prepared=PreparedPlayers.markPrepared(p);play.isEnabled=prepared}
        player.setOnErrorListener{_,_,_->play.isEnabled=false;true}
        play.isEnabled=false;play.setOnClickListener{
            if(prepared){if(PreparedPlayers.isPlaying(player))PreparedPlayers.pause(player)
                else{PreparedPlayers.seek(player,lo.toInt());PreparedPlayers.start(player)}}
        }
        try{player.setDataSource(file.path);player.prepareAsync();handler.post(tick)}catch(_:Exception){play.isEnabled=false}
        val dialog=Ui.AccentBuilder(activity).setTitle(text("Review voice message","بازبینی پیام صوتی")).setView(box)
            .setNegativeButton(android.R.string.cancel,null).setPositiveButton(text("Send","ارسال"),null).create()
        dialog.setOnShowListener{dialog.getButton(androidx.appcompat.app.AlertDialog.BUTTON_POSITIVE).setOnClickListener{
            if(working)return@setOnClickListener
            working=true;PreparedPlayers.pause(player)
            dialog.getButton(androidx.appcompat.app.AlertDialog.BUTTON_POSITIVE).isEnabled=false
            activity.lifecycleScope.launch {
                var cut:File?=null
                try {
                    check(scope==Notice.scope()){"Account changed"}
                    val out=if(lo<=0&&hi>=durationMs)file else withContext(Dispatchers.IO){
                        File.createTempFile("voice-trim-",".m4a",activity.cacheDir).also{cut=it;trim(file,it,lo,hi)}
                    }
                    check(scope==Notice.scope()&&!activity.isFinishing&&!activity.isDestroyed){"Recording review closed"}
                    sent=true;dialog.dismiss();if(out!=file)file.delete()
                    onSend(out,((hi-lo)/1000L).toInt().coerceAtLeast(1))
                }catch(e:Exception){cut?.delete();working=false;range.text=e.message;dialog.getButton(androidx.appcompat.app.AlertDialog.BUTTON_POSITIVE).isEnabled=true}
            }
        }}
        dialog.setOnDismissListener{handler.removeCallbacks(tick);PreparedPlayers.release(player);if(!sent)file.delete()}
        activity.lifecycle.addObserver(object:androidx.lifecycle.DefaultLifecycleObserver{
            override fun onDestroy(owner:androidx.lifecycle.LifecycleOwner){dialog.dismiss();activity.lifecycle.removeObserver(this)}
        })
        dialog.show()
    }
}
