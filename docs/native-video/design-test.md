# Design test: inside a cache

One story in three styles, to select the look of all templates. The owner selects one.

| Style | Command | Look |
|---|---|---|
| A, night | `just shot cache-look/night --format horizontal --preview` | Glass and light on black |
| B, paper | `just shot cache-look/paper --format horizontal --preview` | Ink, flat colours, cut cards, 12 pictures a second |
| C, solid | `just shot cache-look/solid --format horizontal --preview` | 3D objects in daylight |

- The story and the times are in `engine/shots/cache-look/story.ts`. The three styles share them.
- The shots are horizontal only, and are tied to one recorded voice. They are a test, not a template.
- The hash and the place in the table are calculated. 200 ms and 5 ms are sample values.

## The voice

1. Every time you open a page, the browser asks for the same things again.
2. Without a cache, each request goes to the database. It searches the disk, and that takes two hundred milliseconds.
3. So let's look inside the cache. It is a small table, kept in memory.
4. The key is turned into a number, and the number is the place in the table. Nothing there? That is a miss.
5. So the database answers, and the cache keeps a copy.
6. Now the same request comes again. Same key, same place. A hit. Five milliseconds.
7. But every copy gets old. When its timer ends, the cache throws it away.
8. A cache is fast because it knows where to look. It never has to search.
