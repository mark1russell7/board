---
"@mark1russell7/board": minor
---

A board can hold an image: a shape with a stored file as a reference value, `{ "$file": <id> }`. The option `files` of `readBoard` takes the check of the media documents, and `fileProblems` gives its problems. `mountBoard` draws the image from the address that the input `fileUrl` gives. A minor version before 1.0.0, because `BoardShape` has a new kind: a `switch` over each kind needs a case for `image`.
