//! The same measurements as blood/kernels/bench, with the Rust kernels. blood/kernels/bench/run.sh runs both.

use crate::kernels::{self, Q8Act, Q8K};
use crate::kernel_tests::{rows, values, ROW_TYPES, K_TYPES};
use crate::{gguf, pool};
use std::hint::black_box;
use std::time::Instant;

const COLS: usize = 4096;

/// Best time of one call in nanoseconds.
fn best(calls: u32, mut f: impl FnMut()) -> f64 {
    let time = |_| {
        let t = Instant::now();
        (0..calls).for_each(|_| f());
        t.elapsed().as_nanos() as f64 / calls as f64
    };
    (0..15).map(time).fold(f64::MAX, f64::min)
}

pub fn run() {
    let x = values(1, 4 * COLS);
    let xs: Vec<&[f32]> = x.chunks(COLS).collect();
    let q: Vec<Q8Act> = xs.iter().map(|x| kernels::quantize(x)).collect();
    let k: Vec<Q8K> = xs.iter().map(|x| kernels::quantize_k(x)).collect();
    let mut out = [0f32; 4];
    let mut scratch = Vec::new();
    let line = |name: &str, n: usize, ns: f64| println!("{name}/{n} {:.1}", ns / n as f64);
    for ty in ROW_TYPES {
        let (name, len, _) = gguf::type_info(ty).unwrap();
        let row = rows(ty, 7, COLS / len as usize, false);
        line(name, 1, best(500, || out[0] = kernels::dot_row(ty, black_box(&row), black_box(xs[0]), Some(&q[0]), &mut scratch)));
        if ty == 12 {
            let some: Vec<Option<&Q8Act>> = q.iter().map(Some).collect();
            line(name, 4, best(500, || kernels::dot_rows_multi(ty, black_box(&row), &xs, &some, black_box(&mut out), &mut scratch)));
        }
    }
    let all: Vec<&Q8K> = k.iter().collect();
    for ty in K_TYPES {
        let name = format!("{}_k", gguf::type_info(ty).unwrap().0);
        let row = rows(ty, 7, COLS / 256, false);
        for n in [1, 4] {
            line(&name, n, best(500, || kernels::dot_k_multi(ty, black_box(&row), &all[..n], black_box(&mut out[..n]))));
        }
        if ty == 16 {
            line("IQ2_XXS_deep", 4, best(500, || kernels::dot_deep(ty, black_box(&row), &all, black_box(&mut out))));
        }
    }
    for ty in [16, 19] {
        let name = gguf::type_info(ty).unwrap().0;
        for n in [1, 4] {
            line(&format!("{name}_memory"), n, from_memory(ty, &all[..n]));
        }
    }
    let mut y = values(2, COLS);
    line("dot_ff", 1, best(500, || out[0] = kernels::dot_ff(black_box(xs[0]), black_box(xs[1]))));
    line("axpy", 1, best(500, || kernels::axpy(black_box(0.001), black_box(xs[0]), black_box(&mut y))));
    line("quantize", 1, best(500, || drop(black_box(kernels::quantize(black_box(xs[0]))))));
    line("quantize_k", 1, best(500, || drop(black_box(kernels::quantize_k(black_box(xs[0]))))));
    black_box((out, y));
    products();
}

/// The time for a row that is not in the cache, as in a real model. Every call of `best` gets other rows.
fn from_memory(ty: u32, x: &[&Q8K]) -> f64 {
    let some = rows(ty, 7, COLS / 256 * 1024, false);
    let m = some.repeat(200);
    let n = 200 * 1024 / 15;
    let mut parts = m.chunks(some.len() / 1024 * n);
    let mut out = [0f32; 4];
    let ns = best(1, || {
        for row in parts.next().unwrap().chunks(some.len() / 1024) {
            kernels::dot_deep(ty, row, x, black_box(&mut out[..x.len()]));
        }
    });
    ns / n as f64
}

/// `mv_rows` of engine/src/model.rs. That one needs a whole model, so its loop is repeated here.
fn products() {
    for (ty, rows_n) in [(12, 4096), (12, 512), (12, 64), (0, 1024), (14, 120)] {
        let (name, len, bytes) = gguf::type_info(ty).unwrap();
        let size = COLS / len as usize * bytes as usize;
        let m = rows(ty, 7, COLS / len as usize * rows_n, false);
        let x = values(1, COLS);
        for threads in [1, 2, 4] {
            let pool = pool::Pool::keen(threads, std::time::Duration::from_micros(50));
            let ns = best(if rows_n > 512 { 5 } else { 50 }, || {
                let q = kernels::quantize(black_box(&x));
                let mut out = vec![0f32; rows_n];
                let tasks = (threads * 4).min(rows_n);
                let chunk = rows_n.div_ceil(tasks);
                let to = out.as_mut_ptr() as usize;
                pool.run(tasks, |t| {
                    for r in t * chunk..((t + 1) * chunk).min(rows_n) {
                        let v = kernels::dot_row(ty, &m[r * size..][..size], &x, Some(&q), &mut Vec::new());
                        unsafe { (to as *mut f32).add(r).write(v) };
                    }
                });
                black_box(out);
            });
            println!("mv_{name}_{rows_n}x{COLS}_t{threads}/1 {ns:.0}");
        }
    }
}
