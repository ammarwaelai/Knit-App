# Knit 1.0 Beta — Open-Source Android R8 Shrinking & Optimization Rules
# Zero obfuscation (-dontobfuscate) so the released APK matches the public Java source 1:1
# and can be independently audited by anyone.
-dontobfuscate
-optimizationpasses 2
-keepattributes *Annotation*,JavascriptInterface,SourceFile,LineNumberTable

# AndroidManifest entry points (OS launches these by exact class name)
-keep public class eg.ammarwael.knit.MainActivity
-keep public class eg.ammarwael.knit.KnitCameraService
-keep public class eg.ammarwael.knit.KnitScreenService
-keep public class eg.ammarwael.knit.KnitLinkService
-keep public class eg.ammarwael.knit.KnitClipProvider

# Preserve WebView <-> JavaScript @JavascriptInterface bridge methods
-keep class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
