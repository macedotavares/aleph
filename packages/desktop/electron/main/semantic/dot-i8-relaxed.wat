;; dot-i8.wat with relaxed SIMD's dot product: each step multiplies 16
;; bytes of a row by 16 of the query and adds them, four at a time, into the
;; sum, in one instruction. The query's bytes must lie in -63..63 (seven
;; bits) for the result to be the same on every machine, so the index
;; quantizes a query to seven bits for this kernel.
(module
  (memory (export "memory") 1)
  (func (export "dots") (param $rows i32) (param $n i32) (param $d i32) (param $q i32) (param $out i32)
    (local $i i32) (local $k i32) (local $row i32) (local $acc v128)
    (local.set $row (local.get $rows))
    (block $done
      (loop $each
        (br_if $done (i32.ge_u (local.get $i) (local.get $n)))
        (local.set $acc (v128.const i32x4 0 0 0 0))
        (local.set $k (i32.const 0))
        (loop $step
          (local.set $acc (i32x4.relaxed_dot_i8x16_i7x16_add_s
            (v128.load (i32.add (local.get $row) (local.get $k)))
            (v128.load (i32.add (local.get $q) (local.get $k)))
            (local.get $acc)))
          (local.set $k (i32.add (local.get $k) (i32.const 16)))
          (br_if $step (i32.lt_u (local.get $k) (local.get $d))))
        (i32.store (i32.add (local.get $out) (i32.shl (local.get $i) (i32.const 2)))
          (i32.add
            (i32.add (i32x4.extract_lane 0 (local.get $acc)) (i32x4.extract_lane 1 (local.get $acc)))
            (i32.add (i32x4.extract_lane 2 (local.get $acc)) (i32x4.extract_lane 3 (local.get $acc)))))
        (local.set $row (i32.add (local.get $row) (local.get $d)))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $each)))))
