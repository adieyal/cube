# Cube Playback interchange format

The text a solver prints and the viewer (`viewer.html`) reads. The viewer has two
input boxes, **Scramble** and **Solution**, and each takes plain text in this format.

## Scramble

A move sequence (see [Moves](#moves)). Newlines count as whitespace. Labels are not
allowed.

```
R U2 F' L D2 B R' U F2 ...
```

## Solution

One or more lines. Each line is an optional label followed by a move sequence:

```
line  := [label ":"] moves
label := one or more characters other than ":" and newline, trimmed
```

- A labelled line starts a new **phase** with that name.
- An unlabelled line continues the current phase. Unlabelled lines before the first
  label form one unnamed phase.
- Blank lines are ignored.
- With no labels at all, the whole solution is one flat sequence.

```
cross: D R' F2 D'
f2l:   U R U' R' y' U' L' U L
       R U R' U' R U R'
oll:   F R U R' U' F'
pll:   R U R' U R U2 R'
```

That example has four phases: `cross`, `f2l` (two lines), `oll` and `pll`.

## Faces

Faces are named by their position relative to the viewer, not by their colour.
Each letter always refers to the same position, even after a rotation (`x y z`) has
turned different stickers to face it.

| Letter | Name | Position | Colour at start |
|---|---|---|---|
| `U` | Up | top | white |
| `D` | Down | bottom | yellow |
| `F` | Front | facing the viewer | green |
| `B` | Back | away from the viewer | blue |
| `R` | Right | viewer's right | red |
| `L` | Left | viewer's left | orange |

The slices take their names from the layers they sit between:

| Letter | Name | Lies between |
|---|---|---|
| `M` | Middle | `L` and `R` |
| `E` | Equator | `U` and `D` |
| `S` | Standing | `F` and `B` |

## Moves

Moves are separated by one or more whitespace characters. Letters are
case-sensitive. N is the cube size; for v1 it is always 3.

```
move   := base suffix
suffix := "" | "'" | "2" | "2'"
```

`'` turns anticlockwise and `2` is a half turn. `2'` is a half turn made
anticlockwise: it ends in the same state as `2` but animates the other way.
Clockwise means clockwise as seen looking at that face.

| Base | Meaning |
|---|---|
| `U D L R F B` | Outer face layer. |
| `Uw Dw Lw Rw Fw Bw` | Outer two layers (wide). |
| `u d l r f b` | Same as the `w` form: `r` ≡ `Rw`. |
| `kR`, `kU`, … | Only the k-th layer from that face, where 1 ≤ k ≤ N−1. `1R` ≡ `R`. |
| `kRw`, `kUw`, … | The outer k layers, where 2 ≤ k ≤ N−1. `2Rw` ≡ `Rw`. |
| `M` | Middle slice, turning like `L`. On a 3×3, `M` ≡ `2L`. Only defined for odd N. |
| `E` | Equator slice, turning like `D`. Only defined for odd N. |
| `S` | Standing slice, turning like `F`. Only defined for odd N. |
| `x y z` | Whole-cube rotation, turning like `R`, `U` and `F`. |

Identities on a 3×3:

- `x` ≡ `R M' L'`
- `y` ≡ `U E' D'`
- `z` ≡ `F S B'`
- `r` ≡ `R M'`

### Comments, groups and repeats

These apply in both boxes:

- `//` starts a comment that runs to the end of the line, and is ignored.
- Parentheses group moves, and groups may nest. A bare group plays once.
- A number straight after `)` repeats the group: `(R U R' U')3` is those four
  moves three times. The viewer expands repeats, so the move list and move counts
  show every move.
- Typographic quotes (`’`) are read as `'`.

```
cross: D R' F2 D'        // white cross
oll:   (R U R' U')2 F    // repeated trigger
```

### Errors

Any other token is an error, and the viewer names it. Examples:

- `Q`, `R3`, `R''`
- `3R`, `3Rw`, `1Rw`, `3r` on a 3×3 (layer number out of range, or a number on a
  lowercase move)
- `M` on a 4×4
- an unbalanced bracket, `)'`, `)0`

## Orientation and colours

Starting orientation: U white, D yellow, F green, B blue, R red, L orange. Every
sequence is applied to a solved cube in this orientation.

## Solved

A cube counts as solved when every face shows a single colour. Orientation does not
matter, so a solution that ends with a rotation still counts as solved.

## Producing it from code

Print the scramble and the solution, then paste each into its box:

```python
print(" ".join(scramble))
for name, moves in phases:
    print(f"{name}: {' '.join(moves)}")
```
