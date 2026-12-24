# First video: the Azure DNS outage of 14 December 2026

Working title: "How Azure's DNS Failover Triggered a Cascading Failure (December 14, 2026)".
Format: horizontal.

Source: Microsoft's own review, tracking ID JR7S-M18,
<https://azure.status.microsoft/en-us/status/history/?trackingId=JR7S-M18>.
Use only facts from this review, or add a second source here.

## What occurred

1. Two different DNS software stacks answer together, behind a load balancer. The load balancer
   checks the health of each one continuously.
2. A new release of one stack had a cache error. The stack asked upstream servers again and again
   for answers that it already had. Its servers stopped for short periods.
3. The health checks moved traffic to the healthy stack. At the same time, clients tried their
   failed requests again.
4. In all regions but one, the healthy stack had sufficient resources. In West Europe it did not,
   and it failed too.
5. Microsoft moved the traffic to healthy resolvers in other regions.

## Times (UTC, 14 December)

| Time | Event |
|---|---|
| 10:55 | Impact starts |
| 11:05 | Monitoring finds the problem |
| 11:52 | Services such as Microsoft Graph start to fail over |
| 13:32 | The health checks are identified as a contributing factor |
| 14:00 | Staged failover to resolvers in other regions |
| 16:00 | Impact stops |

## Take care with these points

- The first cause was the cache error. The failover spread it. The title is correct, but the
  script must say the two things.
- The first stack was unstable, not fully offline. The thumbnail shows it as offline.
- Only West Europe had this impact. Public DNS zones had no outage.
- Another failover was also the repair.
- Microsoft gives no failure rates and no customer numbers. Do not invent them.
- The Azure Storage outage of 13 and 14 December (YG6T-SK8) is a different incident.

## Thumbnail

`engine/shots/azure-dns/thumbnail.ts`, 1280x720:

```sh
just shot azure-dns/thumbnail --format horizontal --quality high --stills 1 -o thumbnail-4k.png
ffmpeg -i thumbnail-4k.png -vf scale=1280:720:flags=lanczos thumbnail.png
```
