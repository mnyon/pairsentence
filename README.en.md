# PairSentence

Meet two note blocks at random.

> One way to use it: read the two blocks and ask whether they are related, why, and in what way. Write it down, or shuffle to another pair. A connection is written into the daily note you choose, where it remains readable, searchable, and linked through native backlinks.

Where is your data? New connections live in your SiYuan daily note. Legacy JSON remains under `data/storage/petal/pairsentence/` and can be exported from Settings for archival. Import is not available in this version. If legacy connections are detected, the plugin offers to migrate them into today's daily note at startup.

The evening "Today's Review" lists the notes modified today in the current workspace, ordered by their last edit time. It reads the synced block timestamps, so edits made on your phone, desktop, or other devices appear together once they have synced to this device; changes on devices that have not synced yet are not included.

## Gallery

![Desktop discovery: two fictional notes about reading and plants](docs/images/discover.png)

It also works on mobile.

<p>
  <img src="docs/images/mobile-reading.png" width="300" alt="Mobile narrow layout: reading two demo fragments stacked vertically">
  <img src="docs/images/mobile-thought.png" width="300" alt="Mobile narrow layout: revisiting the source and writing a thought inline">
</p>

## Development

Requires Node.js 22+. The plugin has no runtime dependencies; development tools are installed with `npm ci`.

```powershell
npm ci
npm run check   # run all tests and build
npm run build
```

See the [development notes](docs/for-developer.md), [design decisions](docs/decisions.md), and [recent agent handoff](Agent.md). AI and automation agents should start with [AGENTS.md](AGENTS.md).
