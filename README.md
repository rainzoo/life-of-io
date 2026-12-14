# Life of I/O — Linux Storage Stack, traced

Follow a shell command through the Linux storage stack (kernel 6.18): five
journeys traced over the real topology from
[The Linux Storage Stack Diagram v6.18](https://www.thomas-krenn.com/en/wiki/Linux_Storage_Stack_Diagram),
with links to each component’s documentation.

- Landing: `/` — pick a command (`echo "Hello" > file.txt`, `cat file.txt`,
  `touch file.txt`, `grep "Hello" file.txt`,
  `dd if=file.txt of=/dev/null iflag=direct`)
- Explorer: `/explore?journey=write&step=0&node=stack:ext4` — schematic map
  in Focus Mode (current journey path lit, its direct neighbours visible,
  the rest dimmed), inspector with verbatim doc snippets, search
  (`⌘K`), six diagram-group filters, list view, keyboard stepping
  (←/→, Space), and First/Previous/Play/Next/Last scrubber controls.
  “View Full Stack” switches to a static, un-dimmed reference view;
  “Back to Journey” returns.

Original diagram: [The Linux Storage Stack Diagram](https://www.thomas-krenn.com/en/wiki/Linux_Storage_Stack_Diagram)
(Thomas-Krenn wiki) — topology and labels are reproduced from it under
CC-BY-SA 4.0; layout and journeys are this site’s own.

## Develop

```bash
npm ci
npm run dev        # Astro dev server → http://localhost:4321
npm run build      # static build to dist/
npm run preview    # preview dist/
```

## Verify (mirrors CI)

```bash
npm run content:check   # diagram freeze + journeys gate
npm run diagram:check   # regeneration equality
npx astro check
npm run build
npx eslint src/ --max-warnings 0
npx knip
```

Content rules and phase plan: `docs/storage-stack-diagram-plan.md`.
Design contract: `DESIGN.md`. Product truth: `PRODUCT.md`.

Diagram based on [The Linux Storage Stack Diagram](https://www.thomas-krenn.com/en/wiki/Linux_Storage_Stack_Diagram)
(Werner Fischer et al.), CC-BY-SA 4.0 —
https://www.thomas-krenn.com/en/wiki/Linux_Storage_Stack_Diagram
