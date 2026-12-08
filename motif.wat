;; Emit a repeatable atmosphere motif code from a destination seed and note index.
(module
  (func (export "note") (param $seed i32) (param $step i32) (result i32)
    (local $x i32)
    (local.set $x (i32.add (local.get $seed) (i32.mul (local.get $step) (i32.const 0x9e3779b9))))
    (local.set $x (i32.mul (i32.xor (local.get $x) (i32.shr_u (local.get $x) (i32.const 16))) (i32.const 0x7feb352d)))
    (local.set $x (i32.mul (i32.xor (local.get $x) (i32.shr_u (local.get $x) (i32.const 15))) (i32.const 0x846ca68b)))
    (i32.and (i32.xor (local.get $x) (i32.shr_u (local.get $x) (i32.const 16))) (i32.const 15)))
)
