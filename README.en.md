# Starlight Christmas Tree

**[Open the live Christmas tree](https://cc-cmd-course.github.io/starlight-christmas-tree/)**

[中文说明](README.md) · [Credits](NOTICE.md)

![Starlight Christmas Tree](preview.png)

Make a Christmas letter with a wax seal, a photo tree and a soundtrack. The responsive HTML gift includes your letter, photos and custom music. The interface is in Chinese.

The default recording of “クリスマスソング ～リアル・インスト編～” by Crimson Craftsman is excluded from the MIT license. Before publishing the repository, deploying the site or sharing an HTML gift, obtain permission or replace audio/default.mp3 with music you can distribute, update the title in js/music.js and index.html and run npm run build.

## Make a gift

1. Open `ChristmasTree.html` in a recent WebGL browser. On a phone, a trusted HTTPS site is preferable to a chat app's file viewer.
2. Use 添加照片 to add up to 40 images. 我的相册 lets you edit dates, captions and order. 背景音乐 selects a soundtrack.
3. Select 制作礼物 to write the letter. 回忆与放映 sets the opening line, speed, color and photo compression. 藏在树上的话 sets the star and ending messages and the optional opening time.
4. 完整预览 plays the gift without waiting for the opening time. The Pages editor defaults to 快速版, which needs the original website for the default music and full hand tracking. Select 完整离线版 to include both for offline use. Send that file privately. The opening time is a presentation feature and does not encrypt the content.

Tap the wax seal, read the letter and light the tree. The film starts automatically once if photos are present. Use the arrow keys or swipe to browse. Open a palm to rotate, pinch to enlarge a photo, separate the thumb and index finger to release it, and close a fist to gather the tree. Camera access is optional. An HTTPS site or a supported local browser is required for gestures. Offline gesture assets use DecompressionStream. Some devices cannot play compressed audio and will use the built-in music box instead.

## Develop and publish

Use Node.js 22.12 or newer. Run `npm ci`, `npm run build`, `npm test` and `npm start`. Add `?demo=1` to the URL for a repeating demo in a clean browser profile.

To publish the blank editor, enable GitHub Actions as the Pages source and run **Publish the blank editor** manually. The workflow publishes the tested .build/pages directory. After first paint the app prepares hand tracking unless data saving or a slow connection is detected. The camera stays off until requested. Horizontal motion can turn the tree during model loading. Camera and export share verified chunks. Selecting offline export prepares the rest of the resources unless Data Saver is enabled. A custom track skips the default song during export. The full version also works offline. Review your repository before pushing. Keep personal media and exported gifts out of the repository. Anyone who can download a gift can extract its contents.

Photos, songs, preferences and the letter draft are stored in the current browser. Export before removing site data or moving devices. The app processes camera frames locally. For component licenses see [NOTICE.md](NOTICE.md) and [LICENSE](LICENSE).

## Viewing and recovery

Playback controls fade after 2.3 seconds of inactivity. Move the pointer, tap or press a key to bring them back. Pausing keeps controls visible. The gesture invitation follows the closing message after a short pause.

Automatic quality can reduce snow density and render resolution when frame rates stay low. On phones and memory-constrained devices, large albums use smaller display textures while retaining the stored photo blobs for export. New exports check the gift payload with a CRC and include an end marker. Download again or re-export if the check fails. These checks detect accidental damage and do not authenticate the sender.
