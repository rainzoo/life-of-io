# Life of I/O — Linux Storage Stack, traced

Follow a shell command through the Linux storage stack (kernel 6.18): five
journeys traced over the real topology from the Linux Storage Stack Diagram
v6.18, with every component linked to its upstream documentation.

- Landing: `/` — pick a command (`echo "Hello" > file.txt`, `cat`, `touch`,
  `grep`, `dd iflag=direct`)
- Explorer: `/explore?journey=write&step=0&node=stack:ext4` — schematic map
  in journey focus mode, inspector with verbatim doc snippets, search
  (`⌘K`), filters, list view, keyboard stepping (←/→, Space)

## Develop

```bash
npm ci
npm run dev        # Astro dev server
npm run build      # static build to dist/
npm run preview    # preview dist/
```

## Verify (mirrors CI)

```bash
npm run content:check   # diagram freeze + journeys gate
npm run diagram:check   # regeneration equality
npx astro check
npx eslint src/ --max-warnings 0
npx knip
```

Content rules and phase plan: `docs/storage-stack-diagram-plan.md`.
Design contract: `DESIGN.md`. Product truth: `PRODUCT.md`.

Diagram based on The Linux Storage Stack Diagram (Werner Fischer et al.),
CC-BY-SA 4.0 — https://www.thomas-krenn.com/en/wiki/Linux_Storage_Stack_Diagram
