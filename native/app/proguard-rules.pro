# org.json درون اندروید است
-dontwarn org.json.**
-keepclassmembers class ** {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes *Annotation*, Signature
-dontwarn kotlinx.coroutines.**
