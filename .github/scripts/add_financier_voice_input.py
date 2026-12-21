from pathlib import Path

root = Path("financier")
layout = root / "app/src/main/res/layout/bottomsheet_add_transaction.xml"
kotlin = root / "app/src/main/java/com/financier/app/ui/transactions/AddTransactionBottomSheet.kt"

xml = layout.read_text(encoding="utf-8")
anchor = '        <!-- Date + Note row -->'
button = '''        <com.google.android.material.button.MaterialButton
            android:id="@+id/btn_voice_entry"
            style="@style/Widget.Material3.Button.OutlinedButton"
            android:layout_width="match_parent"
            android:layout_height="48dp"
            android:layout_marginBottom="16dp"
            android:text="🎙 Nói để nhập thu chi"
            android:textSize="14sp"
            android:textStyle="bold"
            app:icon="@android:drawable/ic_btn_speak_now"
            app:iconGravity="textStart"
            app:iconTint="@color/primary"
            android:textColor="@color/primary" />

'''
if 'btn_voice_entry' not in xml:
    if anchor not in xml:
        raise SystemExit("Không tìm thấy vị trí chèn nút micro trong layout")
    xml = xml.replace(anchor, button + anchor, 1)
    layout.write_text(xml, encoding="utf-8")

src = kotlin.read_text(encoding="utf-8")
if 'setupVoiceEntry()' not in src:
    src = src.replace('import android.app.Dialog\n', 'import android.app.Dialog\nimport android.content.ActivityNotFoundException\nimport android.content.Intent\n', 1)
    src = src.replace('        setupToggle()\n', '        setupVoiceEntry()\n        setupToggle()\n', 1)
    marker = '    private fun loadInitialAccountsAndCategories() {'
    methods = r'''
    /**
     * Uses Android's speech-recognition activity so audio is handled by the
     * installed speech service. Nothing is saved until the user taps Save.
     */
    private fun setupVoiceEntry() {
        binding.btnVoiceEntry.setOnClickListener {
            val intent = Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                    android.speech.RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE, "vi-VN")
                putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "vi-VN")
                putExtra(android.speech.RecognizerIntent.EXTRA_PROMPT, "Nói khoản thu hoặc chi, ví dụ: mua keo epoxy hết 450 nghìn")
                putExtra(android.speech.RecognizerIntent.EXTRA_MAX_RESULTS, 3)
            }
            try {
                startActivityForResult(intent, REQUEST_VOICE_ENTRY)
            } catch (_: ActivityNotFoundException) {
                Toast.makeText(requireContext(),
                    "Máy chưa có dịch vụ nhận diện giọng nói. Hãy cài hoặc bật Google Speech Services.",
                    Toast.LENGTH_LONG).show()
            }
        }
    }

    @Deprecated("Deprecated in Android, retained for compatibility with the speech-recognition activity")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != REQUEST_VOICE_ENTRY || resultCode != android.app.Activity.RESULT_OK) return
        val spoken = data?.getStringArrayListExtra(android.speech.RecognizerIntent.EXTRA_RESULTS)
            ?.firstOrNull()?.trim().orEmpty()
        if (spoken.isBlank() || _binding == null) return

        binding.etNote.setText(spoken)
        val normalized = normalizeVoiceText(spoken)
        val incomeWords = listOf("thu ", "ban ", "nhan ", "luong", "doanh thu", "hoan tien")
        val expenseWords = listOf("chi ", "mua ", "tra ", "thanh toan", "nap tien")
        when {
            incomeWords.any { normalized.contains(it) } -> setType("INCOME")
            expenseWords.any { normalized.contains(it) } -> setType("EXPENSE")
        }

        val amount = extractVoiceAmount(normalized)
        if (amount != null && amount > 0L) {
            currentAmountStr = amount.toString()
            updateAmountDisplay()
        } else {
            Toast.makeText(requireContext(),
                "Đã nhận giọng nói. Đại ca kiểm tra và nhập số tiền nếu app chưa nhận ra.",
                Toast.LENGTH_LONG).show()
        }

        val categoryHints = listOf(
            listOf("epoxy", "keo", "resin", "vat lieu", "go", "led", "mua hang") to listOf("material", "materials", "shopping", "others"),
            listOf("ship", "van chuyen", "gui hang") to listOf("transport", "shipping", "others"),
            listOf("quang cao", "ads", "marketing") to listOf("marketing", "advertising", "others"),
            listOf("an", "uong", "ca phe") to listOf("food", "dining", "others"),
            listOf("ban den", "don hang", "etsy", "doanh thu") to listOf("sales", "business", "salary", "others")
        )
        val hint = categoryHints.firstOrNull { pair -> pair.first.any { normalized.contains(it) } }
        if (hint != null) {
            val matching = allCategoriesForUser.firstOrNull { category ->
                category.type.equals(selectedType, true) &&
                    hint.second.any { key ->
                        normalizeVoiceText(category.code).contains(key) ||
                            normalizeVoiceText(category.name).contains(key)
                    }
            }
            if (matching != null) {
                selectedCategoryId = matching.id
                selectedCategoryCode = matching.code
                refreshVisibleCategoriesForType(preserveSelection = true)
            }
        }
        Toast.makeText(requireContext(), "Đã nhận: $spoken", Toast.LENGTH_SHORT).show()
    }

    private fun normalizeVoiceText(value: String): String {
        val decomposed = java.text.Normalizer.normalize(value.lowercase(Locale("vi", "VN")), java.text.Normalizer.Form.NFD)
        return decomposed.replace("\\p{Mn}+".toRegex(), "").replace('đ', 'd')
    }

    private fun extractVoiceAmount(text: String): Long? {
        // Prefer spoken digits, including common Vietnamese amount units.
        val withUnitPattern = Regex("(\\d[\\d.,]*)\\s*(ty|ti|trieu|tr|nghin|ngan|k|dong|d)\\b")
        val match = withUnitPattern.find(text) ?: Regex("\\d[\\d.,]*").findAll(text).lastOrNull()
        if (match != null) {
            val raw = (match.groups.getOrNull(1)?.value ?: match.value).replace(".", "").replace(",", "")
            val base = raw.toLongOrNull() ?: return null
            val unit = match.groups.getOrNull(2)?.value.orEmpty()
            val multiplier = when (unit) {
                "ty", "ti" -> 1_000_000_000L
                "trieu", "tr" -> 1_000_000L
                "nghin", "ngan", "k" -> 1_000L
                else -> 1L
            }
            var result = base * multiplier
            // "1 trieu 800" and "1 trieu 800 nghin" are commonly spoken as 1.8m.
            if (unit in listOf("trieu", "tr")) {
                val tail = Regex("trieu\\s+(\\d{1,3})(?:\\s*(nghin|ngan))?").find(text)
                if (tail != null) {
                    val tailValue = tail.groupValues[1].toLongOrNull() ?: 0L
                    result += if (tail.groupValues[2].isNotEmpty()) tailValue * 1_000L else tailValue * 1_000L
                }
            }
            return result
        }

        val words = text.split(Regex("[^a-z0-9]+")).filter { it.isNotBlank() }
        val digitWords = mapOf(
            "khong" to 0L, "mot" to 1L, "mots" to 1L, "mốt" to 1L,
            "hai" to 2L, "ba" to 3L, "bon" to 4L, "tu" to 4L,
            "nam" to 5L, "lam" to 5L, "sau" to 6L, "bay" to 7L,
            "tam" to 8L, "chin" to 9L
        )
        var total = 0L
        var group = 0L
        var lastNumber = 0L
        for (word in words) {
            val number = digitWords[word]
            when {
                number != null -> { lastNumber = number; group += number }
                word == "muoi" -> { if (group == 0L) group = 1L; group *= 10L; lastNumber = 0L }
                word == "tram" -> { if (group == 0L) group = 1L; group *= 100L; lastNumber = 0L }
                word == "nghin" || word == "ngan" -> { total += (group.coerceAtLeast(1L)) * 1_000L; group = 0L; lastNumber = 0L }
                word == "trieu" || word == "tr" -> { total += (group.coerceAtLeast(1L)) * 1_000_000L; group = 0L; lastNumber = 0L }
                word == "ty" || word == "ti" -> { total += (group.coerceAtLeast(1L)) * 1_000_000_000L; group = 0L; lastNumber = 0L }
            }
        }
        return (total + group).takeIf { it > 0L }
    }

    companion object {
        private const val REQUEST_VOICE_ENTRY = 7314
    }

'''
    if marker not in src:
        raise SystemExit("Không tìm thấy vị trí chèn hàm nhận giọng nói")
    src = src.replace(marker, methods + marker, 1)
    kotlin.write_text(src, encoding="utf-8")

print("Voice entry patch applied")
