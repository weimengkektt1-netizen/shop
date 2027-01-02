# Preserve Capacitor plugins, reflection hooks, and MYYouPin JS bridge methods under R8/ProGuard
-keepattributes *Annotation*,JavascriptInterface
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.myyoupin.app.** { *; }
-keep class com.getcapacitor.** { *; }
-keep class com.capacitorjs.** { *; }
-dontwarn com.google.android.gms.**
