# StreamBridge
A Front End Utility to push Internet Media Stream to Physical Displays like BeadaPanel or its Alternatives.
<img src="https://github.com/JT365/StreamBridge/blob/main/clockwall.png" width="1200"/><br>
## Media Formats
* JPG, BMP, PNG, GIF, TIFF, etc
* MP4, ASF, OGG, FLV, WebM, RMVB, MKV, avi, quicktime, H.263/264/265, MPEG-1, MPEG-2
* RGB in various pack
* YUV in various pack

## Browser supported
Opera/CHROME/EDGE

## Web visit
https://jt365.github.io/StreamBridge

## Fruit slice (experimental)
Connect a BeadaPanel and open Fruit slice. Press Start / Restart, then swipe on
the panel to slice fruit. Each fruit scores a point; missing three fruit or
slicing a bomb ends the game. Stop ends the transfer; Close releases the panel.
The existing Dumpling touch input is enabled for models 5S and 8. This game
uses WebGL and needs a browser with WebGL enabled.

The game is adapted from [fruit_ninja_phaser3](https://github.com/DylanCOSTACODER/fruit_ninja_phaser3)
at commit `172ed9caf44bd382e72e020613636c641cb0cf85` (MIT; see
`fruit/UPSTREAM-LICENSE.txt`). Phaser 3.55.2 is included under its MIT license
in `fruit/vendor/LICENSE.txt`.

## Aquarium (experimental)

Connect a BeadaPanel and open Aquarium. Press Start to send the animated
aquarium to the panel, Stop to pause, and Close to release it. Click the aquarium
in the browser preview to feed the fish; panel touch is supported on models 5S
and 8. A blue ring marks a successful feeding. The controls also adjust
rendering quality and time of day. Fish start larger and vary randomly in size,
including fish added through the menu. The menus add fish, plants and a stone;
placement is automatic and changes are not saved after closing the tab.
A browser with WebGL 2 is required.

The scene is adapted from [cyber-eco-fish-tank](https://github.com/Jason-YCX/cyber-eco-fish-tank)
at commit `7998887250fa8c5ed80982d4f0d13f5357acc0b0`. This initial version
omits the upstream room, restricted stones and positioning tools. See
`aquarium/UPSTREAM-LICENSE.txt` for the upstream code license and
`aquarium/ATTRIBUTION.md` for the separate fish and plant asset credits.
When changing aquarium integration scripts, update the corresponding `?v=`
values on the app script, preview page, and tank script so browsers load the
new versions.
