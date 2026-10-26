;; The int8 dot product of every row with one query, for a search by
;; meaning (EA9, docs/plans/ea9-semantic-index-by-change.md):
;; out[i] = rows[i] . q, as 32-bit integers. `d` is the rows' stride, a
;; multiple of 16. Each step widens 16 bytes to 16-bit lanes and sums their
;; products in pairs. Its twin, dot-i8-relaxed.wat, takes a step in one
;; instruction where the runtime has relaxed SIMD.
;;
;; `pnpm kernel` assembles both into kernel-bytes.ts, which the worker
;; loads; kernel.test.ts holds the two together.
(module
  (memory (export "memory") 1)
  (func (export "dots") (param $rows i32) (param $n i32) (param $d i32) (param $q i32) (param $out i32)
    (local $i i32) (local $k i32) (local $row i32) (local $acc v128) (local $a v128) (local $b v128)
    (local.set $row (local.get $rows))
    (block $done
      (loop $each
        (br_if $done (i32.ge_u (local.get $i) (local.get $n)))
        (local.set $acc (v128.const i32x4 0 0 0 0))
        (local.set $k (i32.const 0))
        (loop $step
          (local.set $a (v128.load (i32.add (local.get $row) (local.get $k))))
          (local.set $b (v128.load (i32.add (local.get $q) (local.get $k))))
          (local.set $acc (i32x4.add (local.get $acc)
            (i32x4.dot_i16x8_s (i16x8.extend_low_i8x16_s (local.get $a)) (i16x8.extend_low_i8x16_s (local.get $b)))))
          (local.set $acc (i32x4.add (local.get $acc)
            (i32x4.dot_i16x8_s (i16x8.extend_high_i8x16_s (local.get $a)) (i16x8.extend_high_i8x16_s (local.get $b)))))
          (local.set $k (i32.add (local.get $k) (i32.const 16)))
          (br_if $step (i32.lt_u (local.get $k) (local.get $d))))
        (i32.store (i32.add (local.get $out) (i32.shl (local.get $i) (i32.const 2)))
          (i32.add
            (i32.add (i32x4.extract_lane 0 (local.get $acc)) (i32x4.extract_lane 1 (local.get $acc)))
            (i32.add (i32x4.extract_lane 2 (local.get $acc)) (i32x4.extract_lane 3 (local.get $acc)))))
        (local.set $row (i32.add (local.get $row) (local.get $d)))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $each)))))
