# GSAP Motion Studies

Toggle the motion select in the [lab](index.html), select a facility, activate the signal, and reveal Kernel.

| Mode | Path | Kernel | Decision |
|---|---|---|---|
| A · هادئة | 190 ms route draw | 4px increments, no stagger | Recommended for short repeat interactions. |
| B · سينمائية | 550 ms trace with delayed destination highlight | 17px increments, 70 ms stagger | Recommended default for first exploration. |
| C · استكشافية | 940 ms trace and moving marker | Plates enter from opposite offsets, 130 ms stagger | Keep as optional study. Per-frame SVG geometry sampling adds work. |
| متوقفة / reduced-motion | Complete path in place | Immediately visible | Preserve all controls and content. |

User actions trigger bounded timelines. New actions kill the relevant prior animation. DOM owns selection, GSAP owns route and plate transforms, CSS owns layout. The experiments use GSAP core. Camera parallax, scroll pinning and pointer-driven depth remain research concepts.
