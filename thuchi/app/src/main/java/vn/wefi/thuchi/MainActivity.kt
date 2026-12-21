package vn.wefi.thuchi

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import android.speech.RecognizerIntent
import java.util.Locale

class MainActivity : Activity() {
    private lateinit var web: WebView
    private val voiceRequest = 2026
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        web = WebView(this)
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.webViewClient = WebViewClient()
        web.webChromeClient = WebChromeClient()
        web.addJavascriptInterface(Bridge(), "Android")
        setContentView(web)
        web.loadUrl("file:///android_asset/index.html")
    }
    inner class Bridge {
        @JavascriptInterface fun startVoice() { runOnUiThread { listenVietnamese() } }
        @JavascriptInterface fun saveApiKey(key: String) {
            getSharedPreferences("settings", MODE_PRIVATE).edit().putString("gemini_key", key.trim()).apply()
        }
        @JavascriptInterface fun getApiKey(): String =
            getSharedPreferences("settings", MODE_PRIVATE).getString("gemini_key", "") ?: ""
    }
    private fun listenVietnamese() {
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, "vi-VN")
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "vi-VN")
            putExtra(RecognizerIntent.EXTRA_ONLY_RETURN_LANGUAGE_PREFERENCE, true)
            putExtra(RecognizerIntent.EXTRA_PROMPT, "Nói tiếng Việt: ví dụ chi mua gỗ hết 500 nghìn")
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
        }
        try { startActivityForResult(intent, voiceRequest) }
        catch (_: Exception) { Toast.makeText(this, "Máy chưa có dịch vụ nhận diện giọng nói tiếng Việt. Hãy cài Google Speech Services và chọn tiếng Việt.", Toast.LENGTH_LONG).show() }
    }
    @Deprecated("Deprecated")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == voiceRequest && resultCode == RESULT_OK) {
            val said = data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull().orEmpty()
            val safe = org.json.JSONObject.quote(said)
            web.evaluateJavascript("window.voiceReceived($safe)", null)
        }
    }
}
