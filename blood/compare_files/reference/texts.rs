//! Texts for the comparison of the tokenizers.

pub const TEXTS: &[&str] = &[
    "",
    " ",
    "a",
    "Hello, world!",
    "The quick brown fox jumps over the lazy dog. THE QUICK BROWN FOX! iPhone, McDonald, HTTPServer, eBay2Go",
    // Languages
    "Der Käse fließt über die Straße. GRÖSSE, ẞ und ß, Äpfel, Öl, Übermut",
    "Où est l'été ? L’élève a reçu une pièce de 2 €. Ça, c'était « très » bien…",
    "¿Dónde está el niño? ¡Mañana! Ação, coração, São Paulo",
    "Příliš žluťoučký kůň úpěl ďábelské ódy. Zażółć gęślą jaźń. İstanbul ılık",
    "Η γρήγορη αλεπού. ΑΘΗΝΑ, άνθρωπος, ᾳ ᾼ ὠδή",
    "Съешь же ещё этих мягких французских булок. МОСКВА, Йод",
    "مرحبا بالعالم، كيف حالك؟ السَّلَامُ عَلَيْكُمْ ١٢٣",
    "שלום עולם! בְּרֵאשִׁית בָּרָא אֱלֹהִים",
    "नमस्ते दुनिया, क्या हाल है? १२३ हिन्दी",
    "ওহে বিশ্ব, আপনি কেমন আছেন? ১২৩",
    "สวัสดีชาวโลก ที่นี่กี่โมงแล้ว ๑๒๓",
    "မင်္ဂလာပါ ကမ္ဘာ ၁၂၃",
    "வணக்கம் உலகம், எப்படி இருக்கிறீர்கள்?",
    "你好，世界！今天是2024年1月1日。這是繁體字",
    "こんにちは世界。カタカナ、ひらがな、漢字とﾊﾝｶｸ。東京タワーは333mです",
    "안녕하세요 세계! 한국어 테스트 123",
    "Xin chào thế giới, Việt Nam. Chữ Nôm 𡨸喃",
    "გამარჯობა ᲛᲡᲝᲤᲚᲘᲝ, Բարեւ աշխարհ, ᎣᏏᏲ ꭳꮟꮢ",
    // Letters with a special case
    "ǅungla ǅ ǈ ǋ ǲ, ᾈ ᾼ, ª º ʰ, ⓐ Ⓐ, Ⅳ ⅳ, 𝐀𝐛𝒞, ﬁ ﬂ, ŉ, ſ",
    "aBC ABc AbC ABCdef abcDEF ÄÖü äÖÜ ДАда ΑΒγ aǅb AǅB",
    // Emoji and combining characters
    "😀 😀😀 👍🏽 👨‍👩‍👧‍👦 🏳️‍🌈 🇩🇪🇫🇷 ❤️ 1️⃣ ☎ ™ © 🫠",
    "e\u{301}cole, n\u{303}, a\u{308}\u{323}, \u{301}start, x\u{20d7} 5\u{338} \u{200d}\u{200b}\u{feff}",
    "Z̷̢̛a̸l̶g̴o̵ ͏t͜͡ext",
    // White space
    "a  b   c    d",
    "  two before and after  ",
    "\n",
    "\n\n\n",
    "\r\n",
    "one\ntwo\r\nthree\rfour\n\nfive\r\n\r\nsix\n \n  \n\tseven \n",
    "\ttab\t\ttwo tabs \t mixed\t \tend\t",
    "no\u{a0}break\u{a0}\u{a0}space\u{3000}wide\u{2003}em\u{2028}line\u{85}next\u{b}\u{c}",
    "end with spaces   ",
    "end with a line \n",
    "   \n   \n   x",
    "!\n\n?\r\n.\n /\n//\r\n/",
    // Numbers
    "1 12 123 1234 12345 1234567890 3.14159 1,000,000 -5 +7 1e-10 0x1F 10% $5.99",
    "٣٤٥٦ १२३४५ ½ ² ³⁴ ①② Ⅻ 一二三 𝟘𝟙𝟚𝟛 1٢३4",
    "v1.2.3-beta4 2024-01-01T12:34:56Z 192.168.0.1 a1b2c3",
    // Contractions
    "I'm you're he's we've they'll I'd can't IT'S DON'T WE'LL You'Ve 'tis 's 're '",
    "'s't're've'm'll'd'S'T'RE'VE'M'LL'D'x'r'v'l' 'r'e l'l",
    "It’s “quoted” ‘text’ „so“ ‚so‘ — and – also…",
    "ü's Ü'LL 5's 5'll _'s ''s '' 'ſ I'ſ X'ſ",
    // Code
    "fn main() {\n    println!(\"Hello {}\", x[0] as u32 + 1);\n}\n",
    "def f(x: int) -> str:\n\t\"\"\"Doc.\"\"\"\n\treturn f'{x!r:>10}'  # comment\n",
    "for (int i = 0; i < n; ++i) { a[i] <<= 2; } // done\n#include <stdio.h>\r\n",
    "<div class=\"a b\">&nbsp;<br/></div>\n<!-- x -->",
    "{\"key\": [1, 2.5, null, true], \"b\": {\"c\": \"\\u00e4\\n\"}}",
    "SELECT * FROM t WHERE a='b' AND c != 1; -- end",
    "https://example.com/a/b?c=d&e=f#g C:\\Users\\x\\file.txt ~/.bashrc user@example.com",
    "snake_case camelCase PascalCase SCREAMING_CASE kebab-case __init__ $var @x #tag",
    "$$\\frac{a}{b}$$ **bold** `code` | a | b |\n|---|---|\n- [ ] x\n1. y",
    "====== ------ ...... ////// ,,,,,, !!!!!! ((())) [[[]]] {{{}}} <<<>>>",
    // Marks of the chat formats are text here
    "<|im_start|>user\nHi<|im_end|>\n<|endoftext|>",
    "<think>\nHm.\n</think>\n\nYes",
    "<think></think><think><think></think",
    "a<think>b</think>c<｜DSML｜tool>｜DSML｜",
    "<start_of_turn>user\nHi<end_of_turn><bos><|begin_of_text|><0x41>",
    "▁ ▁▁a ▁b a▁",
    // Bytes that are rare or no text
    "\0 \u{1}\u{2}\u{1b}[0m\u{7f}\u{80}\u{9f}\u{ad}",
    "\u{fffd}\u{fffe}\u{ffff}\u{e000}\u{10ffff}\u{378}\u{e0001}",
    "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "hahahahahahahahahahahaha looooooooooong abababababababab 0000000000000000",
];

/// Random texts are made of these. Each has its own place in at least one splitting rule.
pub const PARTS: &[&str] = &[
    " ", " ", " ", "  ", "\n", "\n", "\r", "\r\n", "\t", "\u{a0}", "\u{3000}", "\u{85}", "a", "b", "e", "s", "t", "re", "ve", "ll", "d", "m", "the", "ing", "S", "T", "RE", "LL", "A", "Z", "'", "'", "'s", "’", "ä", "Ä", "ß", "я", "Я", "ǅ", "ª", "ʰ", "ʻ", "ا", "ש", "अ", "क", "ि", "்", "\u{301}", "\u{5b0}", "\u{fe0f}", "\u{200d}", "一", "的", "か", "カ", "・", "ー", "゙", "，", "。", "한", "ก", "ั", "1", "2", "3", "00", "٣", "²", "½", "Ⅳ", "𝟙", "𝐀", "𝐛", "😀", "🏽", "🇩", "!", ".", ",", "/", "//", "-", "_", "(", ")", "\"", "$", "+", "<", ">", "=", "…", "«", "—", "€", "\0", "\u{1b}", "\u{7f}", "\u{ad}", "\u{200b}", "\u{378}", "\u{ffff}", "▁",
];
