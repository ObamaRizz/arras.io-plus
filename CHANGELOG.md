# Update [2026-11-29] (v2.0.14)
- Fixed live server disconnect (`The connection closed due to an error`) caused by `ArrasModSocket.addEventListener('message')` double-incrementing `_realServerIdx` across Script 1's logger + WASM listeners, and serialized async ChaCha20 send/recv chains into strict FIFO order.
- Isolated userscript IndexedDB storage to `'client-desert-rtx'` so it never overwrites or gets booted by the original author's `'client'` loader.
- Removed the overlapping top-left `Desert >` green button; `Desert RTX` now sits cleanly below `Presets` inside the native `Options` menu and auto-samples live Dark / Light / Custom theme colors directly from WASM.

# Update [2026-11-29] (v2.0.13)
- Fixed critical WebGL2 VAO and `ARRAY_BUFFER` state corruption that broke canvas rendering (whole red screen & missing side menu) even when mod toggles were off.
- Restricted world wall/entity shader tagging strictly to active world draw commands when a world camera is present, protecting native `Options`, `Saves`, `Replays`, and `HUD` side menus.
- Replaced the DOM HTML popup with a native WebGL2-rendered UI integrated directly into the green-arrow side tabs (`Desert >`) and inside the `Options` side menu (`Desert RTX` tab below `Presets`).

# Update [2026-11-28] (v2.0.12)
- Upgraded client base back to latest upstream `v2.0.10` WASM (keeping Spytab Mode, Extrapolation, Notifications HUD, US East fix, Save Clip/Rebuild).
- Added WebGL2 Desert 2.5D Canyon RTX renderer (`src/desert-rtx-gl.js`): world-pinned dunes, canyon strata ridges, oasis pools, cacti, drifting cloud shadows, 2.5D perspective sandstone mesa walls with seamless joints, 3D metallic tanks & cylindrical barrels, and soaring desert birds with shadows.
- Re-added Red Dead Ends (arena floor + bottom-right minimap, solved from server `"R"` tiles and live walls) and Red Aim Line + Crosshair (`+`).
- Integrated P-R-2000 WebSocket ChaCha20 hook (`src/protocol-fov.js`): mouse-wheel FOV zoom (`F9` reset), removed-entity retention (`keepRemoved`), and white dashed 16:9 Server FOV bounds box.
- Added interactive RTX + HUD drawer (`Insert` / top-left button) and hotkeys (`F4`, `F6`, `F7`, `F8`, `F9`).

# Update [2026-11-27]
- Fixed US East servers in the server list.
- Extrapolation improvements and fixes.

# Update [2026-11-27]
- Added Spytab Mode to the Game tab.

# Update [2026-11-26]
- Added Extrapolation to the Performance tab.

# Update [2026-11-26]
- Fixed Movement Timeout not working like the original client.
- Replays that fail to load now show an error instead of loading forever.
- Highlight Your Projectiles is more accurate.
- Fixed different saves showing the same thumbnail.
- Added a Notifications section to the HUD tab.

# Update [2026-11-25]
- Font fix.

# Update [2026-11-25]
- Fixed some issues with replays (hopefully).

# Update [2026-11-24]
- Removed Aim Line and Highlight Dead Ends in the name of justice.

# Update [2026-11-23]
- Mobile fixes and improvements.
- Live Menu Preview is now off by default.

# Update [2026-11-23]
- arras.io+ is now public! New repo: https://github.com/vvaahhee/arras.io-plus
- If you have the old script, remove it and install arras.io+ from the link above.
- Added a Player Bars section to the HUD tab.
- Added a character counter to the chat box and the name box.

# Update [2026-11-22]
- Added Save Clip and Rebuild buttons to the death screen. Save Clip saves a clip of the moments before you died, and Rebuild respawns you with the same build and tank path you died with.
- The death screen now shows your score per minute.
- Added a Death Screen section to the HUD tab. You can pick which lines it shows (time alive, score per minute, kills, score source, cause of death, server info), turn off the dark overlay or the extra buttons, or skip the death screen entirely (it still shows if you had over 500k score).
- Better performance with the WebGL 2 renderer, mostly noticeable on weaker GPUs: roughly 15-20% less GPU work while playing, about a third less on the death screen and about half in the menu.
- Fixed the game using a bit more CPU than it should since the options redesign.
- Fixed new presets sometimes getting the wrong number in their name.

# Update [2026-11-22]
- Added an emoji style picker to the bottom of the HUD tab in options.
- Added fun tab.

# Update [2026-11-21]
- Added a Legacy Controls option to the Controls tab.
- Fixed certain tanks looking weird due to a recent arras update.
- Added some of the new options from the modern client.
- Video exports are now about 1.5x faster, and a bit smaller by default.
- Added Auto Export Clips and Auto Export Recs to the Misc options. It is pretty slow at the moment which i might change in the future, idk.
- Added a Replays button in game under Options.
- The player list is now off by default, you can turn it back on in the HUD tab.
- Fixed closing Saves with Escape in a game also bringing up the menu.

# Update [2026-11-18]
- Fixed smasher tanks and drones sometimes snapping to a different angle.
- Fixed Highlight Your Projectiles no longer highlighting a projectile after it leaves and re enters your fov.

# Update [2026-11-17]
- Slightly improved tank and barrel movement.
- Added an Upgrades section to the HUD tab. You can hide the stat upgrades, tank upgrades or build loader, and right click a tank to preview the tanks after it.
- Added a Kill Bar section to the HUD tab. Pick which counts it shows (kills, assists, boss kills, shape kills), and have it change color based on your kills per 100k score.
- Added an Info section to the HUD tab, so you can pick what the text above the minimap shows. It also has new options for coordinates, speed, time alive and score per minute.
- Added a Leaderboard section to the HUD tab. You can hide the title, names, tank names or icons, show full scores, and choose how many rows it shows.
- Added a Minimap section to the HUD tab with dot size, opacity, and a toggle to show players hiding in the border.
- Added Show HUD and HUD Outline to the HUD tab.
- Added Last Key Priority to the Gameplay options. When you hold two opposite movement keys, you move toward the one you pressed last instead of stopping.
- Added Highlight Dead Ends to the Gameplay options. It marks dead ends in mazes in red, in game and on the minimap.
- Fixed right click stopping your left click fire.
- Fade Large Entities no longer fades walls.
- Fixed extra tooltips showing up when hovering keybinds in Controls.

# Update [2026-11-17]
- Added a Presets tab to options. You can save your settings as a preset, pick which sections it includes, and share it with a code.
- Added Fade Large Entities and Show Hitboxes to the Visual options.
- Added Force 16:9 Aspect Ratio to the Menu options.
- Added Keyboard Display, which shows the keys you're pressing next to the minimap. It comes in small, medium and large.
- Auto Reconnect now works like the one on arras.io. It reconnects 3 seconds after you get disconnected, then tries again every 20 seconds, and the Reconnect button shows the countdown.
- Replays no longer start playing as soon as you open them.
- Fixed replays flashing, showing a black square and resizing when you open them or switch between them.
- Added an Export Default button to replays, which saves the replay as a 1080p video with the default settings. To export the replay file itself, use the new Export button next to Import.
- Fixed the replay deleted message staying up after switching to another replay.
- Fixed background GIFs not playing.
- Fixed dropdowns and tooltips in options showing up under text boxes.
- Fixed thumbnails in replays.

# Update [2026-11-16]
- Redesigned the options menu. Tabs are down the side now, and there's a reset button to put things back to default.
- Updated the keybinds to match the new arras.io controls.
- Added a crosshair cursor, an aim line, and mouse movement (your tank moves toward your cursor).
- Added more grid options: lines, dots or crosses, squares, diagonal lines or hexagons, plus spacing, opacity and thickness.
- Added health bar options: show health %, always show health bars, and bar size.
- Added full scores, a crown over the top player on the leaderboard, and a name size slider.
- Added toggles for hit flash, barrel recoil, round edges and shape spin.
- Added projectile options: opacity, an outline on your own projectiles, and projectile health bars.
- Added a chat tab: hide enemy messages, message duration and size, emoji codes like :joy:, Ez Bypass, and a quick message key.
- Added a performance tab with power saver, quality and text quality sliders.
- You can now use an image or GIF as your background, from a link or a file.
- Pressing Escape in a game now brings up the menu without leaving the game.
- Added server list options to hide empty servers, sort by player count, and remember your filters.
- Screenshots can now be saved as JPG, and you can take them without the HUD.
- You can now turn off the live game preview behind the menu.

# Update [2026-11-09]
- Added Enlarged Minimap to extras. Hold or press Tab to show the minimap big in the middle of the screen, with the names of the players it knows.
- Fixed replay thumbnails sometimes showing up as a dark square.
- Fixed curvy traps having fuzzy edges in WebGL 2 when sharp traps are on too.
- Fixed big gaps between entries in the arras.io changelog.

# Update [2026-11-09]
- Killing an incognito player with over 400k score now tells you their real score. Assists show a minimum, since the score is split between everyone who helped.
- Fixed the last server on the list being faded out.
- The Discord button now links to discord.gg/arrasio.
- Clicking the logo on the main menu no longer takes you to arras.io.

# Update [2026-11-08]
- Fixed right click not working properly.
- Added a HUD editor.
- The client should load much faster now.
- Updates now download in the background. When one is ready, a notification on the main menu lets you update now or later.
- Updates are now less than half the size, so they download faster.
- Sliders in the options and theme tabs now show their value.
- The border thickness slider now goes up to 30.
- Added Instant Fade to extras, when enabled disappearing entities don't have a fading animation.
- Added a Spectate button next to Play.
- Fixed the tab icon sometimes not showing up.

# Update [2026-11-07]
- Redesigned the main menu.
- The upgrade panel doesnt show up when you dont have available points anymore, you can change this in options.
- You now have to solve captcha much less frequently.

# Update [2026-11-06]
- The stat bars no longer block clicks when you have no stat points to spend.
- Video exports now stay within the size limit.
- Fixed things shattering multiple times when lots of things die at once.
- Added motion blur to visual effects.

# Update [2026-11-03]
- Fixed corners on WebGL2.
- Made build loading load the tank first.
- Fixed restore command autofill. 
- Added an option to show/hide effects in the replay systems layers feature.
- Fixed an issue where visual effects made the main menu feel laggy.
- Shatter effect is no longer affected by damage flashes.
- Trails should now follow projectiles until they disappear.

# Update [2026-11-02]
- Added backgrounds to visual effects.
- The debug info now shows how many players are in the server you are in.
- Speed in the debug info is now measured client side and is actually accurate.
- Other small debug info improvements.
- Performance improvements.
- Bloom is now lighter on your GPU.
- Fixed visual effect settings affecting things they shouldnt.
- Builds now also save your tank and upgrade you into it when you load them, turn off Load Build Tanks in the Extras tab to only load the stats.

# Update [2026-11-01]
- Added a Saves menu which automatically stores your saves.
- Added a Saves Menu option to the Extras tab, turn it off to hide the Saves button.
- Added visual effects. (Bloom, Trails and Shattering)

# Update [2026-10-31]
- Fixed markers showing up outside of the minimap.
- Fixed visual glitches in the theme color picker.
- Fixed the color picker's hue jumping around while dragging.
- Increased custom theme capacity.
- Default themes can now be removed.
- Long tooltips are no longer hidden behind the play menu.
- Fixed clicks going through the stat bars into the game.
- Replaced the Featured ArrasTuber button with a link to the Arras Themes library. Credits to Hertz.
- Changed the default themes. Credits to Hertz.
- Added animated theme colors.
- Added a Glass option that makes stuff see through.
- Added an Extras tab to settings, the client's own options are there now.
- Added a Shape Layers option, turn it off to draw shapes without their inner layers.
- Added a Rainbow Team Colors option.
- Added options to turn off the player list and long message splitting.
- Added a Show Hidden Servers option.
- Added a Copy Screenshots option that copies screenshots to your clipboard instead of downloading them.
- Added Auto Reconnect.
- Added an Uncapped Framerate option.
- Added stat builds, save your stats and load them in one click from the Builds button above the stat bars.
- You can now favorite themes.

# Update [2026-10-28]
- Restored the previous frame timing to fix smoothness and FPS display issues.

# Update [2026-10-27]
- Made movement smoother, especially on laggy servers.
- Fixed dying entities speeding up after lag spikes.
- Camera and mouse performance improvements.
- WebGL 2 performance improvements.
- Fixed an issue with themes that caused the client to crash.

# Update [2026-10-26]
- Exported videos are now about half the size.
- Replays no longer stutter when you lag.
- Videos now export as WebM by default, which plays on phones too.
- Added 120 fps to video export.
- Lowered the max video resolution from 4K to 1440p.
- Fixed dread rendering.
- Made long chat messages split into multiple messages when sent.
- Made changelogs show client tab by default.
- Added a "Pentagon Nest" option to settings, which brings back the old pentagon nest in the center of the arena.
- Eyes on walls are now hidden by default, you can change this in settings.
- Updates now load the first time you open the client, no extra refresh needed.

# Update [2026-10-25]
- Added replays/recording.
- Fixed sandbox help notification.
- Fixed main menu resizing.
- Fixed portal playercount text.
- Fixed transparent entities with WebGL 2.
- Fixed keys in sandbox notifications.
- Only 4 notifications are shown at once now, hover over them to see all.
- Improved WebGL 2 performance.
- Optimized eye walls.
- Fixed level calculation.
- Added the player list.
- Options and Players buttons now slide out when hovered.
- Fixed HUD spacing.

# Update [2026-10-24]
- Improved client performance.
- Added WebGL 2.
- Added automatic updates.

# Update [2026-10-23]
- Updated protocol.
- Fixed rendering for traps, builder blocks and bosses.
- Fixed respawning.
- Fixed sandbox commands.
- Added captcha support.
- Added buttons to the death and disconnect screens.
- Fixed an issue with the connecting screen.
- Removed the useless links tab.
- Fixed the client changelog staying cached after an update.
