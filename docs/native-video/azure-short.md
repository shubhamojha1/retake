# Short: the Azure DNS outage

Vertical, style C (solid), approximately 45 s. The facts are from `first-video.md`.
The pictures are in `engine/shots/azure-dns/short.ts`:

```sh
just shot azure-dns/short --stills 24
```

The voice is Brian, with ElevenLabs. The text is in `engine/shots/azure-dns/short.txt`:

```sh
export ELEVENLABS_API_KEY=...
just voice --profile studio --file ../engine/shots/azure-dns/short.txt --save ../.retake/azure-short.json
just shot azure-dns/short --input ../.retake/azure-short.json --preview --gpu --jobs 4
```

The movements start on the words, so a new voice moves them too. Without `--input`, the script runs
at an even speed and has no sound.

A request is a marble. Each DNS stack has a glass container: it shows how much of the capacity is in use.

| # | Voice | Picture |
|---|---|---|
| 1 | Azure's DNS has two separate systems. On December fourteenth, in West Europe, both failed. | One stack on its side, the other too full |
| 2 | DNS turns a name into an address. Without it, nothing connects. | A name card goes in, an address card comes out |
| 3 | The two systems are different DNS stacks, behind one load balancer. | The funnel divides the marbles |
| 4 | Then a new release broke the cache in one of them. It kept asking for answers it already had. | The answer is in the drawer; the stack asks upstream again |
| 5 | Its servers stopped, for short periods. The health check saw that, and moved the traffic. | The gate sends the marbles to the other stack |
| 6 | So the healthy stack got its own requests, the moved requests, and the retries. | Three colours in one container |
| 7 | In West Europe, it did not have the capacity. So it failed too. | The container is too full |
| 8 | The fix was to move the traffic to other regions. A second system only helps if it can carry everything. | Marbles go to two other regions |

- `203.0.113.x` are addresses for documentation, not real ones.
- The number of marbles is not a measurement. Microsoft gives no traffic numbers.
- The review does not say that all of the traffic moved. Do not say "all".
