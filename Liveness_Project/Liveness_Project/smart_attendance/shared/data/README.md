# Shared test data (task S2, days 2 to 5, Person A and Person B together)

Photos and short videos of teammates and volunteers in many conditions. A uses them to test recognition, B uses them to test liveness.

**This folder must never be published (no public GitHub).** Faces are personal biometric data.

## Consent (do this FIRST)
* Ask every person before taking anything. Explain: what is recorded, what it is for (a graduation project), who sees it, and that they can ask you to delete their files at any time.
* Write it down: a short signed note, or a message you keep. Put "yes" in the `consent` column of `metadata.csv` only when you have it.
* Delete everything when the project is finished, unless the person agrees to keep it.

## Naming
Use a code, not a name: `P01`, `P02`, ... Keep the list "code = person" in a separate private file.

`P03_dim_light_02.jpg`   `P03_glasses_video_01.mp4`

## `metadata.csv` (one line per file)
| column | example |
|---|---|
| `file` | `P03_dim_light_02.jpg` |
| `person` | `P03` |
| `condition` | `dim_light` |
| `consent` | `yes` |
| `notes` | `phone camera, 30 cm` |

## Conditions to cover (for each person, a few photos and one 10 second video per condition)
* normal indoor light, bright light, dim light, light from behind (window)
* with and without glasses, with **safety glasses**, with a cap or helmet (if workers wear one)
* distance: close (30 cm), normal (60 cm), far (1 m)
* angle: camera slightly above, below, face slightly turned left and right
* different days (faces look a bit different on different days)

Start collecting on day 2. Do not leave it for the last week: the volunteer tests (B19) need people.
