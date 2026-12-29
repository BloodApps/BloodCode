//! What the tokenizer of the engine makes of texts and tokens.

use crate::gguf::{Gguf, Value};
use crate::os::unicode_category;
use crate::tokenizer::{encode_marked, pretokenize_with, Pre, StreamDecoder, Tokenizer, PRE_DS, PRE_LLAMA3, PRE_O200K, PRE_QWEN};
use std::fmt::Write as _;

const RULES: [(&str, Pre); 4] = [("qwen", PRE_QWEN), ("llama3", PRE_LLAMA3), ("o200k", PRE_O200K), ("deepseek", PRE_DS)];

/// Every character stands here in place of `#`, so that its category decides where to split.
const PLACES: &str = "a#A A#a a#1#  #\n# .#' #'s #Aa 1#Aa";

/// For each character its category and the lengths of the chunks, but only where they change.
pub fn characters(rule: &str) -> String {
    let pre = RULES.iter().find(|r| r.0 == rule).expect("unknown rule").1;
    let (mut out, mut last) = (String::new(), String::new());
    for c in (0..=0x10ffff).filter_map(char::from_u32) {
        let text = PLACES.replace('#', c.encode_utf8(&mut [0; 4]));
        let mut line = format!("{}", unicode_category(c));
        for chunk in pretokenize_with(&text, pre) {
            write!(line, " {}", chunk.chars().count()).unwrap();
        }
        if line != last {
            writeln!(out, "{:x} {line}", c as u32).unwrap();
            last = line;
        }
    }
    out
}

/// The texts and tokens to try are in the file itself, or in `texts.gguf`.
pub fn tokens(path: &str) -> Result<String, String> {
    let g = Gguf::open(path)?;
    let mut tok = Tokenizer::from_gguf(&g)?;
    let mut out = format!("size {} eos {}\n", tok.vocab_size(), tok.eos);
    for id in 0..tok.vocab_size() as u32 {
        write!(out, "piece {id} {}", quoted(tok.piece(id))).unwrap();
        if let Some(special) = tok.special(&String::from_utf8_lossy(tok.piece(id))) {
            write!(out, " special {special}").unwrap();
        }
        out.push('\n');
    }

    let more = Gguf::open("texts.gguf")?;
    let list = |key: &str| g.get(key).or_else(|| more.get(key)).and_then(Value::as_arr).unwrap_or(&[]);
    if g.str("tokenizer.ggml.model") == Some("gemma4") {
        list("texts").iter().filter_map(Value::as_str).for_each(|text| put_text(&mut out, &tok, text));
    } else {
        let own = RULES.iter().find(|r| r.1 == tok.pre).unwrap().0;
        writeln!(out, "own rule {own}").unwrap();
        for (rule, pre) in RULES {
            writeln!(out, "rule {rule}").unwrap();
            tok.pre = pre;
            for text in list("texts").iter().filter_map(Value::as_str) {
                put_text(&mut out, &tok, text);
                out.push_str("chunks");
                pretokenize_with(text, pre).iter().for_each(|c| write!(out, " {}", c.len()).unwrap());
                out.push('\n');
            }
        }
    }
    for ids in list("ids") {
        let ids: Vec<u32> = ids.as_arr().unwrap_or(&[]).iter().filter_map(|id| id.as_u64().map(|id| id as u32)).collect();
        put_ids(&mut out, &tok, &ids);
    }
    Ok(out)
}

fn put_text(out: &mut String, tok: &Tokenizer, text: &str) {
    writeln!(out, "text {}", quoted(text.as_bytes())).unwrap();
    let ids = tok.encode(text);
    put_ids(out, tok, &ids);
    let mut marked = Vec::new();
    encode_marked(tok, text, &mut marked);
    if marked != ids {
        out.push_str("marked ");
        put_ids(out, tok, &marked);
    }
}

fn put_ids(out: &mut String, tok: &Tokenizer, ids: &[u32]) {
    out.push_str("ids");
    ids.iter().for_each(|id| write!(out, " {id}").unwrap());
    write!(out, "\ndecoded {}\nstream", quoted(tok.decode(ids).as_bytes())).unwrap();
    let mut stream = StreamDecoder::default();
    ids.iter().for_each(|id| write!(out, " {}", quoted(stream.push(tok, *id).as_bytes())).unwrap());
    out.push('\n');
}

fn quoted(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len() + 2);
    crate::put_quoted(&mut out, bytes);
    out
}

pub fn unicode_version() -> String {
    let (major, minor, patch) = char::UNICODE_VERSION;
    format!("{major}.{minor}.{patch}")
}

/// Writes `blood/tokenizer/letter_cases.blood`.
pub fn print_letter_cases() {
    let fits = |kind: u32, start: u32, c: u32, category: i8| match kind {
        0 => category == 5,
        1 => category == 1,
        2 => category == 2,
        _ => category == if (c - start) % 2 == 0 { 1 } else { 2 },
    };
    let letters = (0..=0x10ffff).filter_map(char::from_u32).map(|c| (c as u32, unicode_category(c))).filter(|(_, category)| (1..=5).contains(category));
    // Each run goes on as long as one kind fits. What is no letter does not end a run.
    let (mut runs, mut start, mut kinds) = (Vec::new(), 0, Vec::new());
    for (c, category) in letters {
        let left: Vec<u32> = kinds.iter().copied().filter(|kind| fits(*kind, start, c, category)).collect();
        if left.is_empty() {
            runs.extend(kinds.first().map(|kind| start << 4 | kind));
            start = c;
            kinds = (0..4).filter(|kind| fits(*kind, c, c, category)).collect();
        } else {
            kinds = left;
        }
    }
    runs.push(start << 4 | kinds[0]);

    println!("namespace tokenizer\n");
    println!("// Written by `build/bin/reference cases` for Unicode {}. Do not edit.\n", unicode_version());
    println!("/// Runs of letters, without what is between them. The last hexadecimal digit of an entry is the");
    println!("/// kind, the others are the first letter. Kinds: 0 no case, 1 upper case, 2 lower case, 3 upper and");
    println!("/// lower case in turns, where the first letter is upper case.");
    println!("priv const LETTER_CASES: [u32; {}] = [", runs.len());
    for line in runs.chunks(10) {
        println!("    {},", line.iter().map(|run| format!("0x{run:x}")).collect::<Vec<_>>().join(", "));
    }
    println!("]");
}
