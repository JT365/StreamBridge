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

## Panel test (experimental)
Connect a BeadaPanel, close other panel applications, and choose **Panel test**
in the app bar. Choose a stream type before starting: **Write-through**
(`image/x-raw` BGR16, rotated per model) or **RGB565**
(`video/x-raw` RGB16 at native resolution, as used by the clock wall),
**image/png**, or **image/jpeg**. The image modes encode each frame in the
browser; JPEG uses the browser's default quality and may show compression
artifacts. The report records the choice. Rotations use Canvas 2D; acceleration
depends on the browser and device. Follow the questions while watching the panel. The test shows
orientation and colour cards and edge rulers, measures up to eight full-frame
USB writes (stopping after at least two if their combined time reaches 20
seconds), and offers a copyable or downloadable report.
**RGB565 + restart** is an experiment for a one-frame display lag seen with
RGB565: it ends and restarts the stream before each new frame, which also affects
its measured speed. The report also records the panel's platform and firmware.
The speed includes drawing, conversion or encoding, and USB writes; it is not end-to-end display
latency. Stop or close other StreamBridge panel tabs first: this test does not
take exclusive ownership of the panel.

The browser version explicitly skips system and sensor checks, native driver
and video checks, physical brightness control, and reconnect. It does not send
reports automatically. The cards and workflow are adapted from
[Libre Panel](https://github.com/syntensa/libre-panel) by Libre Panel
contributors, revision `ba5ed96cf3776803f1e4e6d7a606c75305a470c9`,
GPL-3.0; this is a modified browser implementation, not a byte-identical port.
