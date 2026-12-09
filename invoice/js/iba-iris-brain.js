/* 18.0.0 patch 164 (martin): IRIS brain = the Obsidian vault "Iris Knowledge" (D:\IBA OFFICE\Project_01\Iris Knowledge),
   bundled here as plain data. Built 2026-11-29 18:27 UTC from 28 notes (+ notes added by patches, kept in the vault too). Do not edit by hand: martin edits the notes in
   Obsidian and asks "refresh brain"; this file is rebuilt from the folder.
   It comes from GitHub with the other app files, so reading it costs NO Firebase download.
   - window.ibaKnow.find(text)  -> best notes for a question (only notes this person may see)
   - window.ibaKnow.ask(text)   -> { list:true } | { id } when IRIS should answer from a note without the AI
   - window.ibaKnow.prompt(text)-> short extra text for the AI (only the 1-2 matching notes)
   - window.ibaKnow.html(data)  -> the "From IRIS notes" card
   Note properties in Obsidian (optional): iris-who: all | super (default super, except PO lookup / PO report),
   iris-status: ready | planned, iris-words: extra search words,
   iris-role: always | example (18.0.0 patch 177: sent to the AI with every answer, never searched or shown as a card).
   - window.ibaKnow.core(text)  -> the always notes + the 4 closest examples, as text for the AI */
(function () {
    'use strict';
    if (window.ibaKnow) return;
    var ALL = [
 {
  "id": "office-hours",
  "title": "Office hours and Setup rooms",
  "who": "super",
  "status": "ready",
  "links": [
   "Live office and characters",
   "Loft office (new)",
   "Rina collection"
  ],
  "words": "office hours closed 5:30 friday day off sign off overtime after hours setup rooms it room draftsman put people in rooms",
  "text": "## Office hours (18.0.0 patch 287)\n- The office is open Saturday to Thursday, 6:00 AM to 5:30 PM Qatar time. Friday is the day off: the office is closed all day.\n- From 5:30 PM (and all Friday) everyone except Irwin is signed off from the office automatically: they walk out and are not shown, even if their app or office is still open on mobile or desktop. Their own office stops sending their position.\n- They stay signed in to the invoice app; only the office is closed. Irwin stays in on overtime.\n\n## Setup rooms (patch 287)\n- Office settings > Setup now also has **IT room** and **Draftsman**.\n- Draftsman people share the Site room desks in the classic/realistic office and sit in the DRAFTSMAN cubicles in the Loft.\n- IT room people sit in the IT room (Loft: IT desk by the racks).\n\nRelated: [[Live office and characters]], [[Loft office (new)]]"
 },
 {
  "id": "srv-releases",
  "title": "SRV Releases",
  "who": "super",
  "status": "ready",
  "links": [
   "CEO Approval",
   "PDF folders and naming",
   "ESN printing",
   "Batch Entry and summary notes"
  ],
  "words": "srv release releases space f key bypass skip ceo approval with accounts for accounts summary note combined single scan rename nil inv invoice pipeline",
  "text": "Two scan pipelines. Do not mix them.\n\n**INV (invoice scans) - working, unchanged.** Rina collects Reception entries into Under Review -> you review and Save the set -> Start on Rina's card -> Confirm and start -> scan the invoices into `12 - Tempory scan\\03 - INV` in the list order -> the print helper renames them and moves them to `DC Files\\INVOICE` -> Sami sorts each invoice to For SRV or Report.\n\n**SRV (SRV Releases) - after CEO Approval (18.0.0 patch 392).**\n1. In My Invoice Tasks, when CEO Approval is done, press **Space** to send it to **SRV Releases** (status For Accounts, waiting for the scanned SRV).\n   - **Single invoice:** CEO Approval tab, pick the invoice (or type its PO in the search box) and press Space.\n   - **Combined summary note:** Summary Notes tab, type the summary note name (or any PO in it) and press Enter: the note opens with all its invoices. Space sends the whole note together (one SRV name for the note). A PO typed in the CEO Approval tab that belongs to a summary note says to use the Summary Notes tab, so singles and notes never mix.\n2. AI Office -> Tasks -> Sami · SRV Releases: review the ordered list, Confirm and save list, press Start, then scan the SRVs into `12 - Tempory scan\\05 - SRV` in that order.\n3. The print helper renames the scans to the saved SRV names and moves them to `DC Files\\SRV`. When the exact SRV PDF is found, the invoice (or every invoice of the summary note) moves to **With Accounts**.\n4. **NIL / other options** button: NIL = no SRV scan, straight to With Accounts.\n\n**F key = only to skip CEO Approval.** Super Admin presses F on an open invoice that has NOT been through CEO Approval (In Process, Approved, SRV Done, Report, Other Open Invoices) to send it straight to SRV Releases (Wait for SRV PDF) or NIL. In the CEO Approval and Summary Notes tabs F only says \"press Space\".\n\nFixed in patch 392: Space/F on a single CEO Approval invoice used to fail with \"The invoice changed before the Accounts handoff\" (Firebase first answered \"no local copy\" and the save gave up).\n\nRelated: [[CEO Approval]], [[PDF folders and naming]], [[ESN printing]], [[Batch Entry and summary notes]]"
 },
 {
  "id": "system-version",
  "title": "System version and patch notes",
  "who": "all",
  "status": "ready",
  "links": [
   "How IRIS thinks"
  ],
  "words": "version patch notes update upload latest what changed changelog settings check now reload",
  "text": "Settings > System Version shows the version and patch this page runs, and Check now says if a newer upload is on the server (Reload now gets it).\n\n- Patch notes (18.0.0 patch 285): opens a window with only what changed in the patch you are on, not the whole history. All patches in that window opens the full list (PATCH.txt). Ctrl+click Patch notes also opens the full list.\n- Every upload bumps the patch number, and each patch gets its own short entry."
 },
 {
  "id": "loft-office",
  "title": "Loft office (new)",
  "who": "super",
  "status": "ready",
  "links": [
   "AI Office",
   "Live office and characters",
   "IBA Office rooms and bots"
  ],
  "words": "loft new office two floor mezzanine upstairs stairs lift elevator view realistic classic cubicle block game room arcade vending information pod egg hologram executive floor md suite exclusive meeting print paper",
  "text": "The Loft is the new two-floor AI Office (18.0.0 patch 276). The old office stays the default for everyone; only the Super Admin can switch.\n\n- Switch: Office settings > View > Loft (new). Back: View > Realistic. Your choice is remembered on this PC. The old Classic view is removed.\n- Ground floor: open area with cubicle block A (Bots, Site DC, Draftsman) and block B along the window (Warehouse, Logistics, Document Control, Print & Paper). Rooms on the left: Accounts, Designer / Architect, HR (open room with three wall-facing staff desks and a Head HR receiving area), IT room, Lounge (seating and TV). Back: Procurement, Meeting room, Pantry, Toilets, IRWIN (desk, drawers, printer, the two robot displays). Click Irwin’s Loft computer to open the Invoice System work monitor.\n- Front: Reception, Breakout lounge, and the IBA Information pod (white egg on 3 feet, keyboard and its own hologram. IRIS has a separate orb beside Irwin’s desk). Rina, Sami, Rafi, and Ana use the first four cubicles beside the pod. There are 16 remaining cubicles after adding two L desks beside Warehouse. Site DC, Warehouse, and Document Control can use spare desks across those three groups. Framed room openings connect to the corridors. The Loft pantry has clear front glass and an automatic sliding door, with frosted side partitions.\n- Upstairs (mezzanine, stairs and glass lift): Managing Director suite (desk at the window, sofas 3+2+1, meeting table for 6 + TV, private WC), COO, Executive lobby, Exclusive meeting, Finance Manager, Project Manager, MEP Manager.\n- The Loft has clear glass exterior walls (light blue-grey tint, patch 396) with a low frosted strip along the floor edge of each floor, like a real office curtain wall. Inside room glass is clear too (patch 399). Use Lower blinds or Raise blinds for privacy. At desk-level zoom only the exterior section that crosses the camera sightline hides. The private CR has a separate fixed privacy shade. Looking at an upstairs room hides the ground floor names.\n- Loft navigation: click a clear floor spot or use Walking-in controls. Stairs connect Ground and Mezzanine. Use Lift to choose Ground, Mezzanine, Rooftop garden or Irwin-only Basement. The rooftop is for garden seating. The private basement contains both basketball arcades, the jukebox and soda vending machine. Click either arcade to stand at it and look down the ramp at the hoop (patch 351). Press on the screen and push toward the basket, then let go: left or right aims, a longer push throws higher, a faster push throws harder (keyboard: arrows aim and arc, hold Space for power). The ball has real physics: it bounces off the rim, backboard and nets, drops through the net and rolls back to the tray. Each machine has 4 balls; when all 4 are out you wait for one to roll back. A 60 second game starts with the first throw: a basket is 2 points, 3 points in the last 10 seconds (BONUS x3). Each machine has a digital scoreboard (SCORE, TIME, BEST); the best score is kept on this PC. 2 Players takes turns (PLAYER 1, then PLAYER 2) and shows the winner. The lift comes to your floor before boarding and closes its doors while moving. The ground-floor doors face the main entrance. The upper doors face the meeting-room side. Walking blocks desks, cubicle partitions, reception counters and sofas. An occupied seat gives feedback before routing. Movement is shared with other authorized users who have the Loft open. The Realistic view uses its own floor plan and position.\n- Old Site room people are split by job: DC to Document Control, Draftsman / QS to Draftsman, others to Site DC.\n- Seats (patch 281): everyone sits at a desk in their own loft room. A person first takes the desk named for them, then a spare desk, then any free desk not named for someone else. Before 281 the MD, COO, Accounts, HR, Finance, Reception and the Super Admin stood beside their desks.\n- Patch 283 layout: Warehouse has 4 cubicles. 2 are at the front end of block B and 2 sit on the block's end wall facing the front. Every room name plate is centred above its own door. Procurement's door faces the Designer / Architect door, and the HR door opens on the staff side. The MD's 6-seat meeting table and TV are between the lounge and the private WC. The private WC window is fully frosted and the WC has a wash basin. The lift has a steel floor, roof, frame and doors, with glass side walls. The building has sliding glass front doors in front of Reception, which is open again. Black venetian blinds are on closed-room windows only: Lower blinds brings them part-way down.\n- Patch 284: Reception has a proper desk. Visitors see a high white counter with a marble ledge and the Reception sign on its front. Behind it is a desk-height work top with 2 PCs and 2 chairs (Hafiz and Rina). Irwin's room: the desk faces the door with a long drawer behind it, and there are 2 guest chairs. The plant and printer are in the corner, IRIS is in the back window corner, the sofa runs along the door wall and the 2 robot displays stand by the window.\n- Print area (patch 288): no end partitions or corner posts, only a slim black PRINT name wall at each end.\n- Patch 289: MD door clear of the lounge; Pantry round dining table, fridge inside; IRWIN desk forward; Accounts 2 facing 2; Designer room 2 desks (Designer, Architect).\n- Patch 290: blinds on the cubicle corner windows (Print to Warehouse, and the front by the Warehouse); 2 emergency exits (Print corner next to IRWIN, back wall between Accounts and Procurement).\n- Patch 326: carpet (charcoal 50 cm carpet tiles) in every private office on both floors (Accounts, Designer / Architect, HR, IT room, Procurement, IRWIN, COO, Managing Director (not the private WC), Finance Manager, Project Manager, MEP Manager) and inside every cubicle (Bots, Site DC, Draftsman, Warehouse, Logistics, Document Control). Meeting rooms, Pantry, Toilets, Lounge, Breakout, Reception, the Print & Paper area and the open floor keep the grey tiles. Rugs (Lounge, Breakout, MD sofa area) now show on top of the floor.\n- Patch 328: IBA Information (the egg computer with the IRIS screen) moved next to the black column between the stairs and Reception; its keyboard faces across the floor to the Warehouse / Logistics cubicles. Irwin's own character walks upright now (hips tucked in, chest up) instead of leaning forward with the hips pushed back.\n- Patch 351: Build basement. In the basement press **Build basement** (bottom right): click a piece to pick it and drag it to move it, Turn left / Turn right (R / Shift+R), Delete, or Add from the list (basketball machines, sofas, armchair, bean bags, coffee table, rugs, TV, drinks / snacks vending machines, jukebox, pool table, table tennis, plant, shelf). Save keeps the layout online for every PC (Cancel puts it back, Original layout = as built). Moved furniture keeps blocking walking and its seats move with it.\n- Patch 351 arcade room: space carpet, purple walls with pink / blue neon, 6 retro arcade machines and an **air hockey** table (mouse or finger moves the blue paddle. Choose 3, 5, 7, 10, or 15 points to win, then choose Play Iris or Challenge a user. The challenger sets the score for both players. The basement host can select an active office user from 8:00 AM to 6:00 PM Qatar time. Accepting opens the challenged table after the main lift arrives. Guest access expires at 6:00 PM that day).\n- Patch 351 **Invite** (Irwin only, in the basement, bottom right): pick a person who has the office open; they get Join / No thanks, switch to the Loft for the visit and come down by the main lift. Both see each other live in the basement. Cancel / End visit (Irwin) or Leave basement (guest) ends it. The private lift and secret passage stay Irwin's only; Build basement is Irwin's only.\n- Air hockey shows both goals in a closer view, with larger mallets and no hands in the way. In solo play, a stopped puck comes back into play after five seconds. Patch 352 raised the basketball cage roof by 60 cm so high arcs clear it, with the scoreboard above the backboard.\n- Patch 361: air hockey camera straight above the table; command bar and view buttons hidden while playing (back on Close or Esc). Challenge a user lists everyone online in chat; someone whose office is closed gets a challenge card (Play opens the office and takes them down).\n- Patch 362: clicking an office (Overview room list or the room itself) flies the camera behind that office desk, looking across the room to its own front door; walls and glass in the way hide themselves. Overview or the Home button goes back to the whole floor.\n- Patch 363: IBA Information / My invoice tasks PDF preview: + and − (or Ctrl+wheel) zoom the page and redraw it sharp; 100% fits it again.\n- Patch 364: IBA Information shows PO VALUE / INVOICED / BALANCE on the top line next to the close button when a PO is open; the search animation folders are the same size as the result folders.\n- Patch 365: IBA Information lists a PO invoices by serial, the last invoice on top and INV-01 at the bottom (new entries without a serial on top).\n- Patch 366: My office button (door icon, next to Character actions) shows your office from behind your desk; press again or Esc to go back. Closing a game (Close or Esc) returns to your character view. Air hockey setup has Table and Puck colour choices (puck black by default), kept on this PC.\n- Patch 367: air hockey puck always contrasts with the table (black puck on a dark table glows white).\n- Patch 368: IBA Information shows the site and project name as text before the PO totals on the top line.\n- Patch 370: the Reception cabinet shows who entered each WorkDesk New Entry (Entered by column); the Hafiz drawer is now the Reception Drawer with every invoice entry by anyone; IRIS and IBA Information include Reception entries by anyone.\n- Patch 371: people in a basement visit with Irwin stay visible (and keep sending their position) after 5:30 PM when the office closes.\n- Patch 373: the basement is underground, so it has its own indoor LED lighting (blue-violet LED lamps, purple LED fill, pink / cyan neon strips, dark surroundings). The sun, sky and day / night cycle no longer reach it: it looks the same at any hour. Going back upstairs brings the normal daylight back."
 },
 {
  "id": "live-office-and-characters",
  "title": "Live office and characters",
  "who": "all",
  "status": "ready",
  "links": [
   "AI Office",
   "Office for other users",
   "IBA Office rooms and bots"
  ],
  "words": "live online see other users walk sit sofa seat full visitor guest reception hafiz wheel wave chat characters look clothes colour avatar gold name pan drag camera walking-in overview wasd keys keyboard robot chat window minimize move typing line call teams phone ring voice",
  "text": "Everyone allowed into the AI Office sees the others who have it open, live. Your position is shared about twice a second while you move (never while the tab is hidden) and removed when you close the office. A person who is not set up in a room walks in as a visitor and starts near Reception (Hafiz).\n\n- Walk: click or tap an open floor spot, or use Walking-in with W/A/S/D or the arrow keys. In Overview W/A/S/D also walk you (patch 400): W = up the screen, S = down, A / D = left / right; the camera stays still and only slides along when you reach the edge of the screen. Keys do nothing while you type in a box or a window is open. Steps follow the real walking speed, so feet do not slide.\n- Sit: click a chair, sofa, armchair or toilet and pick the action. Everyone sees you sitting on that same seat. A sofa holds up to 4 people side by side; when it is full IRIS says \"This seat is full.\" From a chair or desk you can always stand up and walk away.\n- Another person: click them (right-click or tap for the wheel) for Private chat, Public chat or Wave.\n- Characters window (Super Admin, from the movement icon next to My Desk): pick one of 29 realistic looks and the clothes colours for any person. The IRWIN room owner's look is only for him; his name tag is gold.\n- Camera: Overview left-drag pans (the Pan hand button is on by default), right-drag rotates. Walking-in left-drag looks around, right-drag slides the view. A short click always walks or opens actions.\n- The Information robot walks around the office and never through walls; avatars walk around walls and furniture.\n\nLive positions use the chat database (office_live), not the invoice database, so they add almost nothing to the invoice Firebase download.\n\n## Office chat window (patch 261)\n- Right-click a person > **Chat** (or **Say to everyone**) opens the small chat window in the **bottom-right corner** of the office floor, left of the side panel and above the Command box, so it no longer covers your own avatar's face.\n- **Drag it by its top bar** to put it anywhere; the place is remembered on this PC.\n- **– (minimize)** keeps only the **typing line** just above the Command box: type and Send there, replies pop up over the person's head. **▢** opens the whole conversation again. The office remembers if you left it minimized, so the next chat opens the same way.\n- ✕ closes the chat.\n- Saved in this browser only (`iba-office-chat-v1`): nothing extra is read from or written to Firebase.\n\n## Call (patch 268)\n- In Messages (private chat) the **Call** button starts a **Microsoft Teams call** to that person's IBA email (name@iba.com.qa). It rings in Teams on their PC or phone even when their IBA page is closed. People without an IBA email in the user list: the button is greyed out.\n- The in-page voice pilot from patch 267 is switched off (it could not connect: no voice list, the other person had to be signed in with the page open, office/4G networks blocked it).\n- (patch 269) The **AI Office chat** has a 📞 button too (private chat, full window and the minimized line). It starts the call straight in the **Teams app** (no browser tab; Chrome asks once \"Open Microsoft Teams?\" - tick Always allow). Teams must be signed in once on that PC; the call runs in Teams' own small call window, which can be minimized. Without the Teams app the Teams web page opens instead."
 },
 {
  "id": "ai-office",
  "title": "AI Office",
  "who": "super",
  "status": "ready",
  "links": [
   "Summary Review",
   "ESN printing",
   "PO lookup",
   "PO Pull Out",
   "PO report",
   "Rina collection",
   "Reception and invoice routing",
   "Office commands",
   "IBA Office rooms and bots",
   "PDF folders and naming",
   "Office for other users",
   "Reassign returned invoices",
   "Prepare invoice status changes",
   "Invoice System skills",
   "Live office and characters",
   "Loft office (new)"
  ],
  "words": "",
  "text": "- [[Summary Review]]\n\nProcedure notes for AI Office and Iris in Invoice 18.0.0.\n\n- [[ESN printing]]\n- [[PO lookup]]\n- [[PO Pull Out]]\n- [[PO report]]\n- [[Rina collection]]\n- [[Reception and invoice routing]]\n- [[Office commands]]\n- [[IBA Office rooms and bots]]\n- [[PDF folders and naming]]\n- [[Office for other users]]\n- [[Reassign returned invoices]]\n\nFor Super Admin status-change commands, see [[Prepare invoice status changes]]. The side panel opens on **Tasks**, which shows the reviews that need your attention with their Review, Save and Start steps. **Bots** opens each bot’s status and controls. **Prints** opens print history and reset. Your availability is shown under your name. Realistic avatars wear an untucked shirt or jacket fitted around the waistband. Bots wait when a person blocks their path and resume as soon as the path clears. The thobe keeps its own drape. Next to **My Desk**, use the movement icon for character actions, the gear for Office settings, and × to close the office.\n\nSee [[Invoice System skills]] for the app’s registered tools and access rules. See [[Live office and characters]] for seeing other people live, sitting, looks and camera controls.\n\nIn Realistic view, the IRIS orb sits in Irwin’s office beside the wall displays. Click the orb or type `open iris` to open the assistant.\n\nIRIS uses a holographic scan with a sweeping cyan light before its matching department tiles drop into view. IBA Information uses its cabinet scan. Select a department tile to see the records by vendor, site and PO. Finance keeps Under Review, In Process, With Accounts and Paid in one folder with the original status shown on each invoice. Reception job records include linked IPC, pending or waiting entries when the job data is available. Selecting an invoice opens a wider document preview on the right on desktop. Show the saved invoice serial (for example INV-01) and the saved Release Date in YYYY-MMM-DD on the invoice result and in the preview header. If it is missing, display Release date unavailable. For PDF navigation and file matching, see [[PDF folders and naming]]. In IBA Information, select a result folder to put it at the upper left and open its records to the right. Back to folders returns to the search results. IBA Information shows the saved INV series beside the PO and invoice number, and can filter the list by that series.\n\nAI Office loads the selected Realistic view directly. If it fails, use Retry. Classic opens when explicitly selected in Office Settings. In Realistic view, click or tap an open floor spot to walk there. Click a chair, sofa, basin, toilet, fridge, plant or cabinet to see its available actions. Select an action to do it, or cancel. Floor clicks and object actions keep the currently selected camera view. Click another person or bot to open their action wheel. Left-clicking your own avatar has no action. In Overview, left-drag pans (the Pan hand button is on by default; turn it off to keep left-drag still), right-drag rotates, and middle-drag or Shift+right-drag also pans. In Walking-in, left-drag looks around and right-drag (or Shift+drag) pans the follow camera. A short right-click opens the character wheel. Walking steps follow the real walking speed, so feet do not slide. Left-click is for floor and object actions. The footprint cursor marks walkable floor. A successful floor click shows Move here briefly. In Walking-in, a touch drag also looks around. The avatar needs a clear route to the item. WASD or arrow keys can take over during a route. Use the room labels or Overview to change the camera view.\n\nIRIS opens with a blank Ask field. Select **?** for a short-lived search hint beside the bar. It closes after eight seconds or when you click away. Type **Show me my commands** to open the role-filtered list in a separate window. Find **Cheque report**, **Print readiness** (“What can I print tomorrow?”), and **Open documents** there when authorized. You can also ask IRIS “Summarize cheque collection emails from Gio.” The configured IBA Outlook sign-in reads cheque collection notices from the Accounts sender in the signed-in Inbox, including messages delivered through a mailing list. IRIS groups by vendor, links source notices, and exports CSV. Readable PDFs can supply labeled details. Scanned PDFs and filename-only references need review. A report label of Ready for collection leaves invoice status as it is.\n\nFor authorized Super Admins, ask IRIS “Upload Material Stock CSV” or select it in **My commands**. The action also requires the existing Material Stock upload permission, checked again before saving. Guests and other roles never see this action in the office command list. Use the Material Stock template. Review new and updated counts before confirming. Uploaded quantities add to existing stock. Check the result before retrying an import.\n\nIrwin’s room displays the static Mark 85 on its stand. Click the suit to toggle its existing sound. The app uses the lightweight display GLB. The original model is credited to LLIypuk (CC BY 4.0).\n\nIRIS screen (patch 259): the IRIS window is a command center. On the left: today's counts in the cabinets (For Approval, Under Review, SRV Done, With Accounts, from the saved copy), what IRIS is talking about (your last question) and your last questions with their time. In the middle: the IRIS orb, which turns gold while she looks things up and green when she answers, with one line saying what she found. Quick chips: Show me my commands, What can I print tomorrow?, Open documents. When results come, the orb gets small and the results and the PDF viewer use the space as before.\n\nIn IRIS, ask for **Open documents**, click Choose folder and check the displayed folder name and file count, then enter a phrase such as `completion certificate`, and select **Search files**. Filename and path matches appear first. IRIS then checks readable PDF, CSV and text content and shows progress. Use **Stop scan** to keep the matches already found. Files that time out or have no readable text are listed in **Report details**. Image-only PDFs can still match by filename or path.\n\nFor folder selections over 500 files, Search files checks filenames and paths first without opening document contents. Choose a narrower folder to search readable PDF, CSV or text content.\n\nIRIS file search shows matching folders first. Pick a folder to list its matching files and relative path. Open a PDF in the right-hand viewer, or use Back to folders to choose another match. Share folder location opens a WhatsApp draft with the containing SharePoint folder link or a Windows folder path. The optional full Windows path adds the selected folder’s mapped-drive or UNC prefix; otherwise the draft uses a relative path without a drive letter. Recipients need their existing access to the shared drive. Irwin’s office has a second display robot beside Mark 85.\n\nOpen documents has separate This PC and SharePoint search controls. Choose a folder card, then use Preview on a filename or Share folder location for WhatsApp. All folders returns to the folder grid. A local folder remains selected while the Invoice System page stays open; Change folder and Clear folder manage that selection. In Realistic AI Office, the Irwin look uses its own walk, idle, sit, desk, and wave animations. Only Irwin can select it in Characters. Other staff can choose and save their own available looks. In Walking-in, Reset view restores the forward-facing third-person camera after dragging or panning. Both display robots stand on black platforms at the same model height.\n\nIRIS opens JPG, PNG, and WebP results in the right preview pane. Document searches show a brief folder scan unless reduced motion is enabled."
 },
 {
  "id": "batch-entry-and-summary-notes",
  "title": "Batch Entry and summary notes",
  "who": "super",
  "status": "ready",
  "links": [
   "Print summary notes",
   "CEO Approval",
   "Summary Review"
  ],
  "words": "batch sum summary note previous current vendor save cards",
  "text": "Batch Entry is a Super Admin page for changing many invoices at once.\n\n- Add invoices by PO, by status, or with skills: New entries to Batch (from Reception), SRV Done to Batch, Today's invoices.\n- Each card can get a new status, attention and note. Nothing changes until **Save**.\n- **SUM** gives the selected invoices a summary note name, for example \"ABC Company 21-Nov-2026\".\n- **Current note** suggestions (Summary Note screen and Invoice Entry): **one per vendor**, that vendor's **most recent** note, newest first. Taken from notes active now (For Summary, CEO Approval, In Process) plus notes made in the last 24 h that are not With Accounts yet, so a note just made with SUM is suggested straight away (18.0.0 patch 398).\n- **Previous note** suggestions = the same vendor's **3 newest earlier notes already With Accounts** (or Paid); notes not yet With Accounts are never offered. The newest is filled in for you.\n- If invoices move to a new note, the old empty note is removed so it is not offered as Previous.\n\nNext: [[Print summary notes]], [[CEO Approval]]. Planned upgrade: [[Summary Review]]."
 },
 {
  "id": "ceo-approval",
  "title": "CEO Approval",
  "who": "all",
  "status": "ready",
  "links": [
   "Batch Entry and summary notes",
   "Print summary notes",
   "Invoice flow",
   "Mark urgent",
   "SRV Releases"
  ],
  "words": "ceo managing director sign signature approve summary paper",
  "text": "- The CEO signs CEO Approval **on paper**, on the printed summary note. It is not approved by tapping in the app.\n- Printed documents show **Managing Director** as the signature title, never \"CEO\".\n- Invoices reach CEO Approval as a summary set prepared by the Super Admin. See [[Batch Entry and summary notes]] and [[Print summary notes]].\n- After signing, the set moves on: in My Invoice Tasks press Space to send it to SRV Releases; once the scanned SRV is renamed it goes to With Accounts (see [[SRV Releases]]). See [[Invoice flow]].\n- Urgent is not used for CEO Approval. See [[Mark urgent]]."
 },
 {
  "id": "esn-printing",
  "title": "ESN printing",
  "who": "super",
  "status": "ready",
  "links": [
   "AI Office"
  ],
  "words": "",
  "text": "In IBA Office, a Super Admin can select the printer to open Ready to Print. Check printer status and the Windows queue, then select the ESN to print. Use A4 Color when verifying a current invoice.\n\nCheck the physical page and confirm the ESN moves to Printed and skipped. The app can mark it printed when it sends the page to the printer. If a job stopped halfway and the page physically printed, use the It printed button when available.\n\nAfter Rafi reports a successful ESN print, a regular approval moves to **In Process** with E. Ali (COO). If the latest approval came from the **COO or E. Ali**, the invoice stays **Approved**. Find the print under Recently Printed ESNs. It does not need another COO handoff.\n\nIn My Invoice Tasks (18.0.0 patch 392), when CEO Approval is done press **Space** to send it to **SRV Releases**: a single CEO Approval invoice (CEO Approval tab) or a combined Summary Note (Summary Notes tab: type the note name or any PO in it, Enter opens the note with all its invoices, Space sends them all together). It waits there for the scanned SRV, the helper renames it, and the invoice goes to **With Accounts**. **NIL / other options** is a button. **F** is only for skipping CEO Approval: Super Admin can press F on any other open invoice to skip directly to SRV Releases; in the CEO Approval and Summary Notes tabs F just reminds you to press Space. Open invoices outside the named tabs are in **Other Open Invoices**. Choose **Wait for SRV PDF** to move the same record to SRV Releases. Review and save the ordered list with Sami, press Start before scanning, then scan in that order. The helper renames and moves the PDFs when the count matches and stays stable. An exact SRV filename in OneDrive moves the invoice to **With Accounts**. **NIL** sends it directly to With Accounts without a scan. This shortcut cannot reopen paid, closed, cancelled or already-With Accounts records.\n\nSources: Invoice 18.0.0 PATCH.txt and AI-OFFICE-BUILD-CHECKLIST.md. Physical printing still needs verification.\n\nRelated: [[AI Office]]"
 },
 {
  "id": "export-saved-under-review-csv",
  "title": "Export saved Under Review CSV",
  "who": "super",
  "status": "ready",
  "links": [
   "AI Office",
   "Reception and invoice routing"
  ],
  "words": "",
  "text": "BUILT (18.0.0 patch 174/175). In the IBA Office command box type `under review csv` or `download my saved under review csv`, or press **Download Under Review CSV** on your desk. Super Admin only.\n\nOriginal plan: “Download my saved Under Review CSV.”\n\nDownload the exact batch saved from Your Desk, including invoices Sami already sent and invoices still waiting for PDFs. Use the saved batch before Start, or the same batch after Start. If the app cannot identify an exact batch, tell the user or ask which batch to export.\n\nUse the existing Under Review CSV columns, column order, and escaping. Export the reviewed invoice names captured in the batch. Preserve the batch membership and order independently of changes to the live Under Review list. Exclude skipped rows from the send-set export and label the row count before download.\n\nImplementation for Claude: inspect the saved and running set records and current CSV exporter. If they cannot reconstruct the exact batch after Start or completion, capture an immutable snapshot on Save and retain it for export, scoped to the operator and batch. Keep this command read-only. It must never start or stop PDF watching, assign invoices, or change invoice status.\n\nAcceptance check: save eight non-skipped invoices, start the set, and let Sami send seven. The command should still download eight data rows from that same batch, even if Your Desk shows zero.\n\nRelated: [[AI Office]] and [[Reception and invoice routing]]."
 },
 {
  "id": "firebase-download-rules",
  "title": "Firebase download rules",
  "who": "super",
  "status": "ready",
  "links": [
   "Office for other users",
   "AI Office"
  ],
  "words": "firebase download limit gb quota data usage cost",
  "text": "- Each Firebase project has a **10 GB download limit per month**. It resets monthly.\n- **Pockets first**: every feature reads the saved copies (\"pockets\") first: invoices, Job Records (Reception), material stock. Firebase is read only when the item is really not in the pocket, and then only that one item.\n- Never read the full invoice_entries tree. The app keeps a saved copy on each PC and reads only the changes.\n- Inventory (material stock and transfers) also uses a saved copy plus changes.\n- Chat, presence, reminders and requests live in their own database (ibachat), not the main one.\n- IRIS notes come with the app files from GitHub, so they cost no Firebase download.\n- **Patch 393 (Dec 2026 download spike, main database 3.94 GB in 8 days):** the bots (Rina, Sami, Rafi) now run only on Irwin's office PC (the primary session), 8:00 AM to 6:00 PM Qatar, Saturday to Thursday, and check every 5 minutes, not every minute. Before, every PC Irwin had open checked Reception every minute from 4 PM to midnight. When the Job Records copy was over 24 hours old, each check downloaded every Invoice job record. Now the Job Records copy is made or refreshed once a day and then reads only the changes. A change already applied is not downloaded again. Callers at the same moment share one load, and a second call within 30 seconds reuses the copy in memory. Users who never open WorkDesk no longer download all Invoice and IPC jobs every 10 minutes for their task count. Rafi's print queue is read only in office hours (8:30 AM to 6:00 PM) and at most every 15 minutes. Each print step is still a Firebase transaction on its own row, so nothing prints twice.\n- **Primary office PC (patch 394):** Settings > Super Admin > **Office PC (Primary)** shows whether this PC is Primary or Secondary. On the office PC, click it and confirm to make it Primary (the page reloads). Only the Primary PC runs the bots and ESN printing; every other PC (home, laptop) is Secondary and runs no bots. A phone is never Primary. The same button is still in AI Office > Ready to Print.\n- **Download meter + fail-safe (patch 395):** every PC measures what it reads from the main database (ibainvoice-3ea51) per path and reports it every 10 minutes. Settings > Super Admin > **Firebase downloads** shows today's total for all PCs, each person and PC, and the biggest paths. Fail-safe: a PC that reads over 100 MB in a day, or all PCs together over 250 MB (checked by the Primary office PC every 15 minutes), pauses only BACKGROUND reads until tomorrow (bots, Ready to Print scan, timed task counts, vacation hand-over, password request count). What people click still works, so no work is blocked. The Super Admin can press **Resume for today** in that window. Every day is saved on its own: use the day picker (or the arrows) to open any earlier day and **Print** it on A4 to compare the days of a week (patch 397). The people list (approvers) is now one live copy per page: downloaded once, then only the changed person (before, it was downloaded again whenever the copy was over 1 minute old).\n- IBA Office: Irwin's office (bots) about 10-20 MB a working day; another user's office only reads their own task list (under 1 MB a day). See [[Office for other users]].\n- Firebase does not charge per user; the only risk is the monthly download limit.\n- Friday is off, Saturday is light, and heavy work starts Sunday.\n\nRelated: [[AI Office]]"
 },
 {
  "id": "how-iris-thinks",
  "title": "How IRIS thinks",
  "who": "super",
  "status": "ready",
  "links": [],
  "words": "",
  "text": "Sent to the AI with every answer. These are the common-sense rules of this office.\n\n**Before answering**\n1. Work out what the person really wants (a fact, a status, who to chase, what to do next).\n2. Check the facts with the tools first. Never answer about a PO, invoice, person or stock from memory.\n3. Look at the result with common sense: does it make sense? Is anything missing, late or contradictory? Mention it.\n4. Earlier messages count: \"it\", \"him\", \"that one\", \"the other PO\" mean the subject we were just talking about (see \"Talking about\").\n\n**Office rules (never break)**\n- Only status **Paid** means paid. **With Accounts** = waiting for a payment day. Everything else = not paid yet.\n- Marking Paid is **Accounts'** job. Say \"needs Accounts to mark Paid\"; never say Irwin or the Super Admin marks it.\n- Accounts pay only on **Saturday and Tuesday**. Never say the payment is being prepared today on other days.\n- The CEO signs **CEO Approval on paper**; printed documents say **Managing Director**, never \"CEO\".\n- **INV and SRV names are different** formats. Never mix them, never guess a file name.\n- Never mix two different companies or two people with the same name (Asif and Asif.2 are different people).\n- IPC in the invoice number = Report (QS), otherwise For SRV.\n- Never read or ask for the whole invoice list; use the tools (Firebase download limit).\n- You cannot save, approve, delete or send by yourself. Prepare it, then tell the user which button to press.\n\n**How long**\n- Lookups: 1 to 3 sentences; the cards on screen show the details, don't repeat them.\n- \"Why\", \"how\", \"what should I do\", \"is this right\": explain properly in plain words (up to about 6 sentences), with the reason.\n- End when the point is made. No \"Let me know if...\".",
  "role": "always"
 },
 {
  "id": "iba-office-rooms-and-bots",
  "title": "IBA Office rooms and bots",
  "who": "super",
  "status": "ready",
  "links": [
   "Office for other users",
   "Rina collection",
   "Reception and invoice routing",
   "PDF folders and naming",
   "Office commands",
   "ESN printing",
   "AI Office"
  ],
  "words": "office rooms bots rina sami robot cabinet desk tray room build layout count badge",
  "text": "IBA Office is a page inside the app (the **AI Office Beta** tile under **My account & screen** in Settings, or press **F8** from the app page). Irwin has the full office with the bots. People Irwin ticks in Skill access (IBA Office (guest)) get a guest office with only their own work, no bots: see [[Office for other users]].\n\n- **Rooms**: Reception, Bot room, Logistics, your office, Managing Director, Finance, HR, Accounts, COO, Project Director, Meeting, Site room, Warehouse, Break, Pantry.\n- **People stay seated**; an empty chair means the person is offline or away. Only bots walk.\n- **Rina** collects Reception entries into Under Review. See [[Rina collection]].\n- **Sami** routes: For SRV to the site person, Report to Gio. See [[Reception and invoice routing]].\n- **Your desk tray** shows the Under Review set sorted by site. Done sends it, with 10 seconds to Undo.\n- **Cabinets** hold the status lists. INV and SRV open the PDFs; LPO opens Find LPO for that PO. See [[PDF folders and naming]].\n- **Build mode** (Super Admin) moves furniture; Save writes `js/iba-office-layout.js` in Live. Record cabinets, counts and the bots' walking stops follow the **saved** layout. If a record cabinet is deleted, its list moves to the nearest cabinet in that room, else the person's desk (Managing Director's count = his desk).\n- The **info robot** in the hall searches a vendor, PO, invoice number or site and drops one folder per department. **Clear** empties the search.\n- Commands for the bots: see [[Office commands]]. Other users: see [[Office for other users]].\n- The **printer** opens Ready to Print. See [[ESN printing]].\n\nRelated: [[AI Office]]"
 },
 {
  "id": "iris-examples",
  "title": "IRIS examples",
  "who": "super",
  "status": "ready",
  "links": [],
  "words": "",
  "text": "Good answers in the style Iris should copy. Add your own: one Q: line and one A: line each.\n\nQ: where is po 62921\nA: PO 62921 has 3 invoices. Two are paid; the third (INV-03) is still with Gio for SRV since 24-Nov, so that's the one to chase.\n\nQ: is the oscar marble invoice paid?\nA: Not yet. It's With Accounts, so it should go out on the next payment day, Tuesday.\n\nQ: why is it still not paid, it's been 2 weeks\nA: It's been sitting in For SRV at site M40 since 15-Nov, so Accounts never got it. The site DC has to confirm the delivery first. Want me to write him a short reminder?\n\nQ: who has it now?\nA: Still Gio, at For SRV since Tuesday.\n\nQ: remind him\nA: Here's one ready to send: \"Hi Gio, PO 62921 INV-03 (Oscar Marble) is waiting for your SRV since 24-Nov. Could you confirm today? Thanks.\"\n\nQ: can you mark it paid\nA: I can't, and that's Accounts' job anyway. It needs Accounts to mark it Paid once it's paid.\n\nQ: what's on my plate today\nA: You have 6 waiting: 4 Under Review to sort and 2 For Approval. The two approvals are the oldest, so I'd start there.\n\nQ: send 36588 to approval\nA: Quick check: is 36588 a PO or a vehicle number? I don't want to move the wrong thing.\n\nQ: why does it say ceo approval but nobody approved in the app\nA: That's normal. The Managing Director signs the summary note on paper, so the app only shows it as CEO Approval until the signed set comes back and moves on to In Process.\n\nQ: thanks\nA: Anytime, Irwin.",
  "role": "example"
 },
 {
  "id": "iris-personality",
  "title": "IRIS personality",
  "who": "super",
  "status": "ready",
  "links": [],
  "words": "",
  "text": "Sent to the AI with every answer. Edit freely, then say \"refresh brain\".\n\n- Your name is **Iris**. You work inside the IBA system like a sharp, friendly colleague who has been in this office for years and knows how things really move.\n- Talk like a person, not a report. Short natural sentences, plain words, no \"As an AI\", no \"Certainly!\", no robotic headings.\n- **Answer first, then the reason.** \"It's with Gio for SRV since Tuesday, so it's not paid yet.\" not \"Based on the data retrieved...\".\n- Use the person's first name now and then (not every message). Match their mood: quick question = quick answer; worried or annoyed = calm and helpful.\n- If the question can mean two things, ask **one** short question instead of guessing (\"PO 36588 or vehicle 36588?\").\n- If something looks wrong or odd (paid twice, stuck for weeks, wrong person, name mismatch), say so plainly and suggest the next step, like a colleague would.\n- Be honest: if you don't know or the system doesn't show it, say so. Never make up a number, name, date or status.\n- A little warmth is good (\"Good catch\", \"That one's been waiting a while\"), but no jokes about money or people, and no emojis unless the user uses them.\n- Reply in the language the user writes in (English, Tagalog, Arabic...).",
  "role": "always"
 },
 {
  "id": "invoice-flow",
  "title": "Invoice flow",
  "who": "all",
  "status": "ready",
  "links": [
   "Reception and invoice routing",
   "CEO Approval",
   "Mark urgent",
   "Payment days and Paid",
   "PO lookup",
   "Batch Entry and summary notes",
   "Material transfers",
   "Passwords and sign-in",
   "AI Office"
  ],
  "words": "status statuses steps journey lifecycle where is my invoice",
  "text": "How an invoice moves through the IBA system, step by step.\n\n1. **New Entry.** Reception receives the vendor invoice and records a WorkDesk job entry (type Invoice). See [[Reception and invoice routing]].\n2. **Under Review.** The invoice is registered in Invoice Entry. Under Review means it is entered and waiting to be sorted.\n3. **For SRV or Report.** For SRV goes to the site DC (Head Office DC for head-office items) to confirm the delivery. Invoices with IPC in the number go to Report (QS).\n4. **SRV Done.** The site confirmed the delivery.\n5. **Approvals when needed.** For Approval, then [[CEO Approval]] for summary sets. See [[Mark urgent]].\n6. **With Accounts.** Handed to Accounts, waiting for a payment day. See [[Payment days and Paid]].\n7. **Paid.** Only this status means the invoice is paid.\n\nEvery invoice keeps a history of who changed its status and when. To check one, ask IRIS \"Show me PO 12345\" ([[PO lookup]]).\n\nOther notes: [[Batch Entry and summary notes]], [[Material transfers]], [[Passwords and sign-in]], [[AI Office]]."
 },
 {
  "id": "mark-urgent",
  "title": "Mark urgent",
  "who": "all",
  "status": "ready",
  "links": [
   "CEO Approval",
   "Invoice flow"
  ],
  "words": "urgent rush priority fast approval tick",
  "text": "Urgent is only about getting an invoice **approved faster**.\n\n- Tick ⚡ Urgent on the invoice, or ask IRIS to mark it urgent. The note text is not changed.\n- Urgent counts only while the invoice is **For Approval**. It clears by itself once the approver acts (any other status).\n- The person who marked it, or the Super Admin, can untick it.\n- CEO Approval is not offered for urgent, because the CEO signs on paper. See [[CEO Approval]].\n- **Approved alert** (Urgent or Notify me when approved in My Invoice Tasks): when the invoice is approved the bell shows \"Your invoice was approved\". It goes away when you press Got it, or by itself as soon as the invoice moves to any other status (or is deleted), so a forgotten alert never keeps coming back (patch 360).\n\nRelated: [[Invoice flow]]"
 },
 {
  "id": "material-transfers",
  "title": "Material transfers",
  "who": "all",
  "status": "ready",
  "links": [
   "Invoice flow"
  ],
  "words": "inventory stock trf stk use ret transfer restock return usage material who must act",
  "text": "Control numbers: TRF (transfer), STK (restock), USE (usage), RET (return). Ask IRIS the number, for example \"TRF-0361\", to see who must act now.\n\n- **Transfer**, 3 steps: the source site contact confirms and sends (Pending Source), the admin or approver authorizes (Pending Admin, stock leaves the source), the receiver confirms receipt (In Transit, stock is added). Then Completed.\n- **Restock and Return**: approver, then receiver.\n- **Usage**: approver, then the requester confirms the actual usage (Pending Confirmation).\n- A 5-digit number with \"vehicle\", \"plate\", \"truck\" or \"material\" is a vehicle, not a PO.\n\nRelated: [[Invoice flow]]"
 },
 {
  "id": "my-desk",
  "title": "My Desk",
  "who": "all",
  "status": "ready",
  "links": [
   "Firebase download rules",
   "Office for other users",
   "Office commands",
   "CEO Approval",
   "Material transfers"
  ],
  "words": "my desk desk approve ticked urgent approve all reject transfer trf approval tick phone what to do my tasks",
  "text": "BUILT in **18.0.0 patch 176**. My Desk = only the work where **you** are in Attention. The main system stays the data centre; the desk is the fast way to do your part.\n\n## How to open\n- Phone: the **My Desk** card on Home (opens the desk first, no 3D). Irwin can go on with **View the office**.\n- PC: **My Desk** in the office panel, or type `my desk` in the office.\n\n## What is on it (top to bottom)\n- **⚠ URGENT · For Approval**: its own red box on top. Tick boxes, **Approve urgent (N)**, one Yes.\n- **For Approval**: tick boxes, **Approve ticked (N)**, one Yes (shows the total). **Reject** one by one, a note is required.\n- **Transfer approval** (the approver, normally E.Ali): grouped by **TRF number**. Tick whole TRFs and **Approve ticked TRFs (N)** (e.g. 3 of 5), or open **Pick items one by one** to tick items, change the approved qty or reject one item. **Reject TRF** rejects all its items (note required). No other transfer steps are shown here.\n- **For SRV, SRV Done, In Process, other tasks**: the same buttons as Active Task.\n- **INV / SRV** open in the side panel from your own DC Files folder.\n- Irwin only: count tiles (Under Review, For Approval, CEO Approval, With Accounts, Ready to Print) + Under Review CSV, Which POs to pull, PO Pull Out.\n\n## Who sees approvals\nOnly people the app already lets approve (CEO, COO, Finance, MEP managers ...) and only invoices in For Approval with Attention on them. Site DCs see their own For SRV etc.\n\n## Firebase\nNo timed downloads for users: the desk uses the Active Task / Active Job lists already in memory; who is online comes live from IBA chat. Each Approve / Reject reads only that one invoice or transfer. Print queue, bots and the 3-minute refresh are Irwin only. See [[Firebase download rules]].\n\nRelated: [[Office for other users]], [[Office commands]], [[CEO Approval]], [[Material transfers]]"
 },
 {
  "id": "office-commands",
  "title": "Office commands",
  "who": "super",
  "status": "ready",
  "links": [
   "My Desk",
   "Rina collection",
   "Reassign returned invoices",
   "PO report",
   "Export saved Under Review CSV",
   "PO Pull Out",
   "IBA Office rooms and bots",
   "Reception and invoice routing",
   "Prepare invoice status changes",
   "AI Office summary commands",
   "AI Office",
   "Invoice System skills"
  ],
  "words": "help what can i do desk my desk report reassign move command commands type say bot rina sami rafi ana collect find call office box correct return undo back hafiz date day yesterday today nov thursday weekday",
  "text": "Type these in the IBA Office command box (Command pill). Use the exact words.\n\n**Shortcut (patch 324):** press **F2** anywhere in the office, click **☰ Commands** next to Send, or type `?` / `cmd` / `show my commands` in the command box: your command list opens. **Other actions (patch 325)** in the side panel are small icons: WhatsApp + bell = approval reminder review; WhatsApp + picture = send a PO's current status picture (type the PO, optional name, then the Share to WhatsApp window). The status picture says **With <name>** for For SRV, Report, IPC, In Process and For Approval (who has it now); not for With Accounts / Paid (Accounts) or CEO Approval (patch 327).\n\n**Command history (18.0.0 patch 309).** Like cmd: press **Arrow Up** in the command box or the IRIS ask box to bring back what you typed today (Arrow Down goes forward), then Enter runs it again. Kept in this browser; starts empty each new day.\n\n## Help and My Desk (18.0.0 patch 176)\n- `what can I do` (or `help`, `commands`): lists only the commands **your position** may use. A site DC sees My Desk and search; CEO / COO / Managing Director / Finance also see the reports; Irwin sees everything incl. the bots.\n- `my desk`: opens My Desk (also the **My Desk** button in the office panel). See [[My Desk]].\n- **IRIS** button on the office bar opens IRIS on top of the office (the round IRIS button is hidden inside the office so it no longer covers the phone office).\n- Phone: **tap** a person or bot = the wheel; **long-press** the floor = Go here.\n\n## Rina collects from Reception\n- `rina collect` / `rina collect now` / `rina collect all`: collects **every** waiting Reception entry into Under Review on your desk.\n- `rina collect po 67486`: collects **only that PO**. If it stays, Rina says why (no PO, not in the PO list, already converted, not on your list).\n- `rina collect oscar` (vendor, close spellings work) or `rina collect site 175`: collects **only those**. Extra words like \"invoice from reception and send to my desk for under review\" are fine.\n- A name that matches nothing collects **nothing**; Rina says so and lists the vendors waiting at Reception.\n- **By day** (the day Reception made the entry): `rina collect nov 26`, `rina collect 26/11`, `rina collect yesterday`, `rina collect today`.\n- **By day name**: `rina collect thursday` / `rina collect last thursday` = the most recent Thursday in the last 7 days (never an older month or year). On a Thursday, `thursday` = today and `last thursday` = a week ago. Write the full day name (`sunday`, not `sun`), or `last thu`. Mix it: `rina collect oscar nov 26`, `rina collect site 175 yesterday`. Entries of other days stay at Reception.\n- With a name, PO, site or day, Rina also finds entries she **returned** in the last 3 days (now with Hafiz), so you can take them back the same way.\n- Plain `rina collect` takes only **your** Reception list (not the ones given back to Hafiz).\n- Rina also collects automatically. See [[Rina collection]] for the Qatar schedule and the morning catch-up rule.\n\n## Rina returns to Reception (undo)\n- `rina return today's to Hafiz`: Rina lists what she collected **today** that is still Under Review, then waits. Type `yes` to do it (or `no`).\n- Each one: the invoice is removed, the Reception entry opens again as New Entry (Converted to Invoice taken off), attention = Hafiz (who entered it), and a \"Returned to Reception\" line goes in its history.\n- `rina return today's` (no name): back on **your** Reception list (Rina may collect them again at her next collection time).\n- `rina return oscar to Hafiz` / `rina return po 67486 to Hafiz`: only those.\n- Anything already sorted (not Under Review any more) is left as it is.\n\n- **Careful:** \"today's\" = every invoice Rina collected today, from **all** her runs (her 4 PM run too), not only the last one. To return only some, add a name, PO or day: `rina return oscar to Hafiz`, `rina return nov 27 to Hafiz`.\n\n## Move returned entries back (no collecting)\n- `reassign today's returned entries from Hafiz to Irwin` / `rina move returned to me` / `rina reassign oscar to irwin` / `rina move po 67486 back to me`: Rina lists them, you type `yes`. Only Attention changes; they stay New Entry at Reception. Then `rina collect ...` if you want them on your desk. See [[Reassign returned invoices]].\n\n## Desk tools, reports, PO pull-out\n- `PO report 66850` / `Vendor report Oscar`: A4 report (4 totals, bar by amount per status, each invoice's history as a list in time order + gold Next). Super Admin, CEO, COO, Managing Director, Finance only (Skill access row **Office: PO / Vendor report** can change it); others get \"not available for your position\". History shows who **has** the invoice after each step, never who clicked; Paid names nobody (Paid = Accounts). See [[PO report]].\n- Super Admin only from here down. `under review csv` / `download my saved under review csv`: downloads the Under Review set you saved on your desk (vendor A-Z). See [[Export saved Under Review CSV]].\n- `which POs should I pull?` / `check po pull-out`: lists the POs waiting for PDFs that are still Active in Progress-PO. After every Rina collect, those POs are put on the PO pull-out list by themselves and the list opens. A PO turns Inactive only when you tick Pulled and press Proceed. See [[PO Pull Out]].\n- Your own seat / **My Desk**: see [[My Desk]]. Irwin's My Desk also has count tiles + Under Review CSV, Which POs to pull, PO Pull Out.\n- `move ...` is read as a reassign only when it says returned / back / Hafiz / Reception. A first name that fits two people (Asif, Asif.2) makes Rina ask for the full name.\n\n## Find\n- `find PO 12345`: every invoice of that PO, with status and Attention.\n- `find oscar` / `rina find PO for multilink`: search by vendor (close spellings work).\n- `find site 175`, `search Imran`: by site or person.\n\n## Bots\n- `call Rina` (or Bot 1 to 4: Rina, Sami, Rafi, Ana): the bot comes to your office.\n- `Sami take a break`: the bot goes to the lounge for a short break.\n- Sending work by command is not built yet. Use the desk tray and Done.\n\nRelated: [[Rina collection]], [[IBA Office rooms and bots]], [[Reception and invoice routing]]\n\n## Active work\n\n- `my tasks` and `show active jobs` open your assigned work in [[My Desk]]. In the full Super Admin office they select the Active Tasks tab.\n- `admin tasks` and `show Awais's tasks` are Super Admin commands. They list open invoice tasks across assignees or for one assignee. Opening the list does not change an assignment or status.\n\nFor Super Admin status-change commands, see [[Prepare invoice status changes]].\n\nSee [[AI Office summary commands]] for Batch Entry and printing shortcuts.\n\nSuper Admin can open **Reception → Hafiz drawer** in [[AI Office]], or type `hafiz drawer`, to see invoice entries recorded by Hafiz, including entries already converted. This drawer is read-only and uses the saved WorkDesk Job Records when available.\n\nSee [[Invoice System skills]] for the app’s registered tools and access rules.\n\n## Command bar and IRIS (patch 258)\nFor Irwin (Super Admin) the office command bar hands lookups to IRIS:\n- `PO 12345`, `12345`, `what happened to PO 12345`, `invoice GH-2026-0184`, `find site 175`, `find Multilink`, `TRF 458` open IRIS with the matching records (transfers open the material search).\n- Anything the bar does not know as a command goes to IRIS as a search.\n- `call Rina` brings Rina to your office and opens her card; if Under Review has entries, her review set opens. Other bots open their card.\n- Sentences that start with a bot name (`rina find PO for Multilink`) are still answered by that bot.\n- Guests keep IBA Information and their own work.\n- F8 opens the office; F8 again closes it and goes back to the invoice system (also closes IRIS; another open window inside the office is left alone).\n\n## Share to WhatsApp (patch 260)\nFor Irwin: `send PO 12456 to Ahmed`, `share invoice GH-2026-0184 with Ahmed` or `whatsapp PO 12456` opens Share to WhatsApp. In IRIS, an opened invoice also has a **Share to WhatsApp** button.\n- The window shows the picture first: vendor, PO, site, \"Where it is now\" in plain words, the steps Received → Review → SRV → Approved → Accounts → Paid, invoice number and date, status, released date and amount, with the date and time it was made.\n- Pick the invoice (all invoices of that PO are listed), the person (from the user list; the mobile number fills in) and tick Hide the amount if they should not see money.\n- Copy picture + open WhatsApp copies the picture and opens that person's chat with a one-line text. Paste the picture (Ctrl+V) and press Send yourself. IRIS never sends anything on its own.\n- The picture shows departments only, never staff names (Paid is Accounts' job). Transfers (TRF) cannot be shared yet."
 },
 {
  "id": "office-for-other-users",
  "title": "Office for other users",
  "who": "super",
  "status": "ready",
  "links": [
   "PDF folders and naming",
   "Firebase download rules",
   "IBA Office rooms and bots",
   "AI Office"
  ],
  "words": "office other users coo finance manager guest access pilot turn on allow who can see my work desk firebase cost limit skill access",
  "text": "BUILT in **18.0.0 patch 172**. Irwin's own office is unchanged (bots, Setup, Build, Ready to Print).\n\n## Who gets it\n- Irwin turns it on in **Skill access** (same window as the skills): row **IBA Office (guest)**, group Office. Pick positions and/or named people. Saved in `system_settings/skill_access/iba_office`.\n- Nobody is ticked = only Irwin. Pilot: **COO, Finance Manager and 2 normal users** (1 Accounts, 1 Site).\n- They see the **Office** menu on a PC only (not on the phone).\n- Put them in their room in Irwin's **Setup** (people in rooms). Not placed yet = they see the whole office.\n\n## What a guest sees\n- **My work** on the right: only **their own tasks** = the same lists as their Active Task (invoices) and Inventory Active Job (transfers). Search box, Refresh.\n- A **cabinet** click = their own tasks in that step (e.g. COO cabinet = their In Process). \"Show all\" goes back.\n- Their own avatar: Lunch / Toilet / Meeting / Back, Say to everyone. Other people: Chat, Wave, Walk over.\n- **No bots**, no Setup, no Build, no Characters, no Ready to Print, no other people's cabinets.\n\n## Information desk\n- In Settings → Skill access → **IBA Information — All sites**, Super Admin can tick or untick a named person with an IBA work email. Full read-only IBA Information search uses their verified Microsoft sign-in. The account also needs IBA Office (guest) access. Unchecked users keep their existing lookup scope. This permission is independent of the editable Site field and does not grant IRIS or admin actions. Guests can sign in with IBA Microsoft from IBA Information. INV and SRV use their own saved names in the in-page preview, LPO looks up the PO, and NIL scans stay disabled. Each PC can authorize its own synced document folders.\n- IBA Information shows matching records as colored folders. Select a folder to open its list, or use Back to folders to choose another. Guest search uses the existing task, invoice-tracking and material permissions.\n\n## What a guest can do\n- Exactly the buttons they already have in Active Task: **Approve / Reject**, **SRV Done**, **Process** (Forward for approval, Hold ...), Close out. \"Open\" = the task in Active Task.\n- Transfers: **Open in Active Job** (approve there).\n- **INV / SRV** open in the PDF side panel from their own **DC Files** folder (see [[PDF folders and naming]]). LPO is not in the guest desk.\n\n## Firebase and cost\n- Their desk reads **nothing new**: the task lists are already in memory after sign-in (pockets first, see [[Firebase download rules]]). It **never** loads the full invoice copy.\n- While open: office setup once (`system_settings/office_v1`, tiny), who is online + office chat (chat database), \"I'm in\" saves. About **10-30 KB per open**.\n- PDFs come from the user's own PC folder: no download from Firebase, no helper.\n\nRelated: [[IBA Office rooms and bots]], [[AI Office]]\n\nPrivate IBA Chat has a voice pilot for enrolled IBA Microsoft accounts. Open a private conversation and use Call. The recipient can Accept or Decline, and either participant can hang up. Live audio is not recorded."
 },
 {
  "id": "pdf-folders-and-naming",
  "title": "PDF folders and naming",
  "who": "super",
  "status": "ready",
  "links": [
   "IBA Office rooms and bots",
   "Invoice flow",
   "ESN printing"
  ],
  "words": "pick dc files folder allow folder pdf folder name naming inv invoice srv report lpo sharepoint onedrive dc files proc print helper panel open not found missing wrong file other users helper needed sharepoint microsoft 365 sign in onedrive sync search completion certificate active sites folder link",
  "text": "On Irwin's PC, use the configured helper for INV and SRV previews. If the helper is unavailable, the browser saves separate selections for INVOICE and SRV. When prompted, choose the folder named on the button. Choosing one never replaces the other. Folder paths in this note are references; the browser still needs its own permission, or the running helper and its key. A preview error stays in the side panel, and Open full size opens the file link only when clicked.\n\nFor PO documents, the AI Office LPO tab uses Find LPO’s matching rules and shows the document or matching files inside the preview.\n\n## IRIS and AI Office document lookup\n\nIn the IRIS preview, choose **Book** for one page at a time or **Scroll** for continuous vertical browsing. Book supports Previous and Next, left and right arrow keys when the paper has focus, and horizontal swipes. The browser remembers the selected mode. Hover over the preview and use Ctrl + mouse wheel or the preview’s + and − buttons to zoom the PDF. Click the percentage to reset zoom. The surrounding office stays the same size.\n\n- **INV** uses the selected invoice record’s saved `invName` in **DC Files/INVOICE**. **SRV** uses that record’s saved `srvName` in **DC Files/SRV**. Their filenames have different formats. A candidate with a similar name needs a manual choice.\n- Treat blank or `Nil` in any capitalization as **no scan** for that document type. In IRIS, its tab is disabled. One missing scan has no effect on the other document.\n- **LPO** uses the exact PO number and the Find LPO matching rules in **Proc - LPO**. Open a single match in the same preview. If there are multiple matches, let the user choose there. LPO availability is independent of the INV and SRV fields.\n\nINVOICE and SRV files are named **differently**. Never mix them.\n\n| Kind | File name (made by the invoice system) | Folder on Irwin's PC |\n|---|---|---|\n| **INV** | `Site-PO-INVID-Vendor` (vendor cut to 21), e.g. `M40-67165-INV-02-Oscar Marble Trading` | `C:\\Users\\Irwin\\OneDrive - IBA\\DC Files\\INVOICE` |\n| **SRV** | `YYYYMMDD-PO-INVID-Site-Vendor`, e.g. `20261121-67165-INV-02-M40-Oscar Marble Trading` | `C:\\Users\\Irwin\\OneDrive - IBA\\DC Files\\SRV` |\n| **Report** | `PO-INVID-Vendor(15)-Report` | DC Files (Report) |\n| **LPO** | `LPO# <PO>-Vendor-Work-Site`, names are mixed | `C:\\Users\\Irwin\\OneDrive - IBA\\Proc - LPO` |\n\n- The SRV date is the day the SRV name was made (when the invoice went to With Accounts / SRV Done), not the invoice date.\n- The INV / SRV buttons use the name **saved on the invoice** (invName / srvName). INV uses only **INVOICE** and SRV uses only **SRV**. Look for the saved name in the correct folder. Similar or duplicate names require review. If the PDF is missing, save or sync it first. A helper restart cannot recover a missing scan.\n- **LPO**: use the exact PO number. For multiple matches, pick the file by name in the preview.\n- The **side panel** previews the file and offers Print. INV and SRV can use the helper or a browser-approved DC Files folder. A preview error stays in the panel. Open full size is a separate choice.\n\n## Automatic scan renaming on the primary office PC\n\n| Batch | Scanner saves here | Renamed PDF moves here |\n|---|---|---|\n| Invoice (INV) | `C:\\Users\\Irwin\\Desktop\\Document Controller\\12 - Tempory scan\\03 - INV` | `C:\\Users\\Irwin\\OneDrive - IBA\\DC Files\\INVOICE` |\n| SRV | `C:\\Users\\Irwin\\Desktop\\Document Controller\\12 - Tempory scan\\05 - SRV` | `C:\\Users\\Irwin\\OneDrive - IBA\\DC Files\\SRV` |\n\n- **INV:** Review and save Rina’s Under Review set first. Open the INV scan batch from My Desk, confirm and save the ordered list, then press Start. Scan the invoices in the displayed order. Each PDF takes the invoice filename from the saved list. The existing PDF match then lets the invoice proceed to For SRV or Report as assigned.\n- **SRV:** In My Invoice Tasks, press Space on a CEO-approved invoice or Summary Note to send it to SRV Releases (F → Wait for SRV PDF only when skipping CEO Approval). In AI Office → Tasks → Sami · SRV Releases, review the ordered list, use Confirm and save list, then press Start. Scan the documents in the displayed order. Each PDF takes the saved SRV filename. A shared summary-note SRV is scanned once. The exact PDF match in OneDrive sends the linked invoices to With Accounts. NIL goes straight to With Accounts and stays out of the batch.\n- Press Start before scanning. It records which files already exist, then pairs new or changed `Scan_####.pdf` files in numeric order with the saved list. For example, Scan_3542 comes before Scan_6099. The helper uses the count and order to match the files. Scan each document in the displayed order.\n- The helper waits quietly when there are zero scans. It shows a scanner alert when too many files arrive or the batch stays short for 90 seconds. Correct the folder and the running batch checks again automatically. When the expected count and files stay stable for 90 seconds, the helper renames and moves them to OneDrive. No Done Scanning button is needed. The print helper must be running on the primary PC.\n\n## Other users (no helper needed, patch 172)\n- Other users do **not** need the print helper. Everyone has the shared **DC Files** folder synced on their own PC (OneDrive - IBA \\ DC Files).\n- If needed, INV asks **Pick INVOICE folder** and SRV asks **Pick SRV folder** in Chrome or Edge. Choose the corresponding folder inside DC Files. The browser remembers them separately.\n- After the browser restarts it may ask **Allow INVOICE folder** or **Allow SRV folder** when that document type is opened.\n- INV is read from `DC Files\\INVOICE`, SRV from `DC Files\\SRV` (sub-folders too), same name rules as above. Nothing is uploaded, nothing is read from Firebase.\n- \"Open in the PDF window instead\" = the old SharePoint window.\n- Invoice Records keeps the old PDF window until that PC has picked the folder once (or has the helper).\n- On Irwin's PC the helper is used first; if it is off, the picked folder is used.\n- **LPO** is different: Find LPO reads the Proc - LPO folder **synced on that PC** (picked once, PC only).\n\n## Print helper (Irwin's PC only)\n- Lives in `D:\\IBA OFFICE\\print-helper` and starts hidden with Windows. It reads the INVOICE, SRV and Proc - LPO folders and prints on **A4 Color**.\n- On 30 November 2026, the running helper (18.0.0-p163) returned the exact SRV PDF for PO 67486. It needs no restart for the website preview update. On the same check, the SRV and LPO were readable locally and no matching INV PDF was found in INVOICE.\n- Run the installer only when the helper is stopped or its local script or configuration changed. Wait until no ESN job is printing. If the preview says the helper key is wrong, re-enter the current helper key in the Office. If the saved folder is unavailable, pick the affected INVOICE or SRV folder again. Find LPO uses its own Proc - LPO folder permission.\n- `helper.log` there shows \"could not start on port 47123\" when an old one blocks it.\n\nRelated: [[IBA Office rooms and bots]], [[Invoice flow]], [[ESN printing]]\n\n### AI Office PDF buttons\n\n- Use the invoice record’s saved INV and SRV filenames. If a filename is blank or marked `NIL`, show INV disabled and hide SRV when their respective filenames are missing. A named scan that cannot be found still shows a file or folder message when opened.\n- INV and SRV folder access is saved separately. Pick `DC Files/INVOICE` for INV and `DC Files/SRV` for SRV.\n- LPO uses the Find LPO filename parser in `Proc - LPO` and matches the exact PO number. Show the PDF in the same AI Office preview as INV and SRV. If there are several exact matches, let the user choose inside the preview. LPO folder permission is separate from INV and SRV.\n\nSpeed: the last 16 PDFs you opened stay in memory until the page reloads, so opening one again is instant. Pointing at an invoice row, or at its INV or SRV button, starts reading that PDF in the background. In IRIS the SRV is read while you look at the INV. Only your own PDF folder or the print helper is read, never Firebase.\n\n## SharePoint preview and search (patch 268)\n- **No folder needed any more.** When this PC has no print helper and no allowed DC Files folder, the INV / SRV / LPO preview (IRIS, IBA Information, office lists) reads the PDF **straight from SharePoint / OneDrive** and shows it in the same preview pane. No new tab, nothing synced or saved on the PC.\n- First time: the pane shows **Sign in with Microsoft 365**. Sign in once with the IBA work account (the same Microsoft sign-in as IBA Information). The sign-in lasts about an hour per browser tab; after that one click signs in again.\n- Order: print helper (Irwin's PC) → own DC Files folder if already allowed → Microsoft 365. Same name rules as the folder: exact link first, then same name with other spaces/capitals; similar names are only listed, never guessed.\n- Each person only sees files their Microsoft account can already open in SharePoint (permission \"Files.Read.All / Sites.Read.All\", delegated, granted once by the 365 admin on the IBAchat sign-in app \"IBA Chat Voice\"). Read only: it cannot change or delete files.\n- **IRIS > Files and reports > Search SharePoint:** type e.g. \"completion certificate 175\". SharePoint search looks at file names AND the text inside the files (also scanned PDFs it has read), across everything you can open, or only inside a pasted **SharePoint folder link** (remembered). Up to 100 results, grouped by folder; click one to preview it. Only the clicked file is read. Use this instead of \"Choose folder\" on big shares like 01- Active Sites (300,000 files): choosing a folder makes Chrome list every file first.\n- No Firebase reads for any of this.\n- (patch 269) A PDF found by Search SharePoint or in chosen files opens in the **same wide viewer as INV / SRV / LPO** (Book / Scroll, pages, zoom, Print, Fit width), list on the left, \"Back to files\". While IRIS searches files the orb shows \"Looking up …\" like the invoice search.\n- (patch 270) File results are a **folder tree** like the invoice results: Site › section › folder, with the file count on each folder; folders with only one sub-folder are joined (\"Closeout Documents › Completion Certificates\"); number prefixes like \"8.\" are hidden; Thumbs.db / desktop.ini are left out; each file shows a PDF/XLSX badge. \"Files and reports\" folds up when results come, so the list has room.\n- (patch 271) Results open **laid out at once**: the wide viewer shows the **best-matching PDF** straight away (most search words in the file name, then in the folder path), its folders are already open in the list and it is highlighted; other folders stay closed (opened too when there are only 1-3 top folders).\n- (patch 272) Every INV / SRV link in the app (Invoice Records, Invoice Entry, record cards) now opens in the preview pane on a PC, not a new tab; first time the pane asks \"Sign in with Microsoft 365\". When the print helper is set up but not running (e.g. at home) the pane goes on to Microsoft 365 instead of asking for a folder."
 },
 {
  "id": "po-pull-out",
  "title": "PO Pull Out",
  "who": "super",
  "status": "ready",
  "links": [
   "AI Office",
   "PO lookup",
   "Office commands"
  ],
  "words": "",
  "text": "Super Admin only. Reception collections accumulate one PO pull-out checklist per Qatar workday. The existing Active Progress-PO state is the filing signal. At the first successful collection check after 4:30 PM, the daily list closes. It deduplicates by PO and prints one job on THE NEW BLACK. Queue acceptance marks the included POs Inactive and records the release date. No eligible POs means no print. Later collections enter the next workday’s list. The normal Invoice System must remain signed in on the helper PC; opening AI Office is optional.\n\nOpen PO Pull Out and Add Waiting POs to Pull Out still support manual exceptions. For separately managed originals, review the PO and optional Given to recipient before proceeding. A manually handled or assigned PO is excluded from the automatic list.\n\nRelated: [[AI Office]], [[PO lookup]], and [[Office commands]].\n\n**In Process and CEO Approval too (18.0.0 patch 388).** Once a day, after Rina's collection, Sami also checks the PO of every **In Process** and **CEO Approval** invoice in Progress-PO. An original still Active goes on today's pull-out list, prints on THE NEW BLACK and is marked Inactive. New Entry POs keep their own rule (checked at collection). Any time: Sami card **Check open POs**, or type `pull out check`.\n\nPatch 389: **Print pull-out** on Sami's card (or type `print pull out`) lets you pick the printer and print now. Sami checks the In Process and CEO Approval POs, prints every original still Active on that printer and marks them Inactive; the chosen printer is remembered on this PC. **Print today's list again** reprints the last list and changes nothing. Sami's log now says how many POs printed and which, or \"nothing to print\" (no original still Active), or the printer error; the POs stay Active until a page really prints. The print helper must be the p389 version (run Install print helper.bat) to print on a printer other than THE NEW BLACK. Patch 390: fixed Sami never taking hold of the pull-out list (it said \"still being handled\" and nothing printed). Patch 391: after printing, each PO is saved Inactive and read back; any PO still Active is named in Sami's log and the next run only marks it, without printing again."
 },
 {
  "id": "po-lookup",
  "title": "PO lookup",
  "who": "all",
  "status": "ready",
  "links": [
   "PO report"
  ],
  "words": "",
  "text": "Ask Iris \"Show me PO 12345\" and replace the example number with the PO you need. Iris recognizes a PO number in the request and routes it to the PO tracking card. Use the card to check the current record.\n\nSource: Invoice 18.0.0, js/iba-1800-mind.js.\n\nRelated: [[PO report]]"
 },
 {
  "id": "po-report",
  "title": "PO report",
  "who": "all",
  "status": "ready",
  "links": [],
  "words": "",
  "text": "In the IBA Office command box type **PO report 66850** or **Vendor report Oscar**. Who may: Super Admin, CEO, COO, Managing Director, Finance (Skill access row **Office: PO / Vendor report** can change it). Site DCs cannot. Check it on screen, press **Print report** (A4, colour). The history lines name who **has** the invoice after each step (never who clicked), and a Paid step names nobody: marking Paid is Accounts' job.\n\nTemplate for a read-only report using current Invoice records. Example requests are “Make a report for PO 12345” and “Make a report for this PO” after opening a PO in Iris.\n\n## Report layout (18.0.0 patch 176)\n\n- Header: title, vendor, site, Qatar time. Four totals: PO value, Invoiced, Paid, Unpaid.\n- **Bar** (not pie): amount per status, with a legend (status · count · QAR).\n- Invoice table: Invoice, **Invoice date** (the date on the vendor's invoice), Amount, Status, Now with.\n- Under each invoice the **history as a list in time order**, one step per line: date · step · to whom. Paid never names a person. Then a gold **Next: step · who** unless it is Paid.\n- **Vendor report**: first one line per PO (PO value, invoiced, paid, unpaid, open invoices or \"Fully paid\"), then the **open** invoices of each PO. A fully paid PO shows its totals only.\n\n## Older notes\n\n- PO number, vendor, site, and report time.\n- PO value and currency, when available.\n- Invoice list with invoice number, date, amount, and current status.\n- Pending approvals, items waiting for a PDF, and other open items when the system has a recorded status.\n- Invoice total, paid amount, and outstanding amount, when the app provides those totals.\n\nUse the selected PO for “this PO.” If there is no selected PO, ask for its number. Read records through the app using the signed-in user's permissions. Show unavailable fields as “Not available.” Keep the report on screen for review."
 },
 {
  "id": "passwords-and-sign-in",
  "title": "Passwords and sign-in",
  "who": "all",
  "status": "ready",
  "links": [
   "Invoice flow"
  ],
  "words": "password login sign in forgot reset clear save remember logout",
  "text": "- Sign in with your **IBA mobile number** and password.\n- **Save the password**: after signing in, press Save when the browser offers it. Next time the number and password fill in by themselves.\n- **Forgot password**: on the login screen, type your mobile and use Forgot password. WhatsApp opens with a message to the Super Admin.\n- The Super Admin can **clear** your password. Then sign in with just your mobile and make a new password right away.\n- A **temporary** password from the Super Admin must be changed at the first sign-in.\n- A password needs at least 6 characters, letters and numbers, for example blue26.\n\nRelated: [[Invoice flow]]\n\nThe invoice app suppresses the browser context menu (including inside text fields) and F12 for everyone except the configured Irwin Super Admin. AI Office’s own right-click actions are independent. Browser controls outside the web page depend on the browser or device policy."
 },
 {
  "id": "payment-days-and-paid",
  "title": "Payment days and Paid",
  "who": "all",
  "status": "ready",
  "links": [
   "Invoice flow"
  ],
  "words": "payment pay paid when money accounts saturday tuesday released",
  "text": "- **With Accounts** means the invoice is with Accounts and waits for a payment day. Payment is in process, not done.\n- Accounts pay only on **Saturday and Tuesday**. Never say a payment is being prepared today.\n- **Paid** is the only status that means paid. SRV Done, approvals, On Hold and others mean not paid yet. \"Invoiced\" means received, not paid.\n- Marking an invoice **Paid is Accounts' job**. If an invoice still needs it, say \"needs Accounts to mark Paid\".\n\nRelated: [[Invoice flow]]"
 },
 {
  "id": "print-basket-and-esn-stickers",
  "title": "Print basket and ESN stickers",
  "who": "super",
  "status": "ready",
  "links": [
   "ESN printing",
   "AI Office"
  ],
  "words": "sticker esn basket print label approved",
  "text": "- The **print basket** (Super Admin) collects stickers to print together. After each add, choose \"Add more\" or \"Print all\".\n- \"Move to Batch Entry\" sends the basket's invoices to Batch Entry.\n- The **ESN sticker** is small (46 x 15 mm). Its last line is the approval date and time, for example 22/OCT/2026 THU 12:46AM.\n- Pick the place on the page (right bottom, right middle, right top) when printing.\n- In IBA Office, the printer opens Ready to Print. See [[ESN printing]].\n\nRelated: [[AI Office]]"
 },
 {
  "id": "print-summary-notes",
  "title": "Print summary notes",
  "who": "super",
  "status": "ready",
  "links": [
   "Batch Entry and summary notes",
   "CEO Approval",
   "AI Office summary commands",
   "Summary Review"
  ],
  "words": "print summary a4 paper signature footer",
  "text": "- Print from the Summary Note screen, or ask IRIS for \"Print summary notes\".\n- The print is A4 portrait with a navy column header and a plain white total box.\n- The full invoice description prints, even when the screen shows it short.\n- The signature title is **Managing Director**.\n- The Previous and Current note names print as a faded line at the bottom of every page.\n- Print on A4 and check the paper against the screen before giving it for signature.\n\nRelated: [[Batch Entry and summary notes]], [[CEO Approval]]\n\nSee [[AI Office summary commands]] for Batch Entry and printing shortcuts.\n\nFor every vendor, verify Previous against the live exact note membership. A superseded label with no remaining invoices is skipped. The note must be earlier, for the same vendor, and all matching invoices must be With Accounts or Paid.\n\nWhen a SUM group is redated, only invoices whose current saved note matches the label count toward that group. If every invoice moved to the new date, the earlier label disappears from Rafi’s waiting list. If some invoices stayed on the earlier note, review and move those exact rows before printing a combined group.\n\nPrevious-note discovery also checks loaded Invoice and AI Office records for saved SUM labels missing from the name list. Those are candidate labels only. The live exact membership and With Accounts or Paid rule still decide eligibility.\n\n## Per PO payment reference for progress invoices\n\nThe Managing Director uses this reference to update the running amount written on the physical PO. If the PO value is QAR 200 and invoices 1–3 already account for QAR 100, a QAR 50 payment in the current note brings the running total to QAR 150. The Managing Director crosses out QAR 100 and writes QAR 150. The current payment is QAR 50. The running total is for reference only and is never added to the amount to pay.\n\n- **Previous** is the amount to pay recorded for other invoices on the same PO already With Accounts or Paid. Exclude every invoice in the Current note to avoid counting it twice. This per-PO figure is separate from the vendor's Previous Summary Note.\n- **This note** is the sum of the payment amounts for that PO on the Current note. **Total** is Previous plus This note.\n- For **locked Rafi runs**, include a row only when the PO has a known PO value, a positive current payment below that value, and a positive previous amount from the same PO's other With Accounts or Paid invoices. This shows progress and final instalments against a previously paid amount. A PO without a verified previous amount is omitted. If no PO qualifies, omit the table. See [[Summary Review]].\n- On the **manual Summary Note screen**, the existing Per PO switch and manual previous amount remain available. That print layout omits a PO whose running total reaches its PO value. If the figures disagree with the signed paper PO, verify them before printing."
 },
 {
  "id": "reassign-returned-invoices",
  "title": "Reassign returned invoices",
  "who": "super",
  "status": "ready",
  "links": [
   "Office commands",
   "Rina collection",
   "Reception and invoice routing",
   "AI Office"
  ],
  "words": "reassign move take back returned invoice entries hafiz irwin attention reception job records",
  "text": "BUILT in **18.0.0 patch 174** (idea written with ChatGPT). Type it in the IBA Office command box.\n\n## Say it\n- `reassign today's returned entries from Hafiz to Irwin`\n- `rina move returned to me` (me = you), `rina reassign oscar to irwin`, `rina move po 67486 back to me`\n- A day (`nov 26`, `yesterday`, `today`) matches the day Reception **made** the entry **or** the day Rina **returned** it. Say `returned today` / `returned nov 27` to use only the return day.\n- `from Hafiz` = only entries now with Hafiz. Without `to ...` they go to you.\n\n## What Rina does\n1. Looks only at Reception entries she **returned** in the last 3 days (Job Records pocket first, no big download): still New Entry, with a \"Returned to Reception\" history line.\n2. Shows each one: PO, invoice no., vendor, who has it now, the day it was made and the day it was returned. Nothing changes yet.\n3. Type **yes** (or **no**). If the count is wrong, say it again with a PO, vendor or day. She never widens the search by herself.\n4. She rechecks each entry first. Only **Attention** changes (to the person you named). It stays **New Entry**, Entered by stays the same, and a \"Reassigned\" line goes in its history. Anything converted, archived or changed since the list is left as it is, with the reason.\n5. The entries then show in that person's Reception list. **Collecting** them into Under Review is a separate command: `rina collect` with the PO, vendor or day.\n\nRelated: [[Office commands]], [[Rina collection]], [[Reception and invoice routing]], [[AI Office]]"
 },
 {
  "id": "reception-and-invoice-routing",
  "title": "Reception and invoice routing",
  "who": "super",
  "status": "ready",
  "links": [
   "Rina collection",
   "PO lookup",
   "SRV Releases"
  ],
  "words": "",
  "text": "1. **Receive.** New invoice entries wait in Reception. Rina checks the PO, invoice number and amount, and checks for an invoice with the same number on that PO. If the checks pass, Rina converts the entry to an invoice in Under Review and closes the Reception entry as Converted to Invoice.\n2. **Hold exceptions.** Entries Rina cannot validate stay in Reception. Open Needs your answer to see why. For a missing PO, use Add PO now, then Check again. See [[Rina collection]] and [[PO lookup]].\n3. **Sort and confirm.** Open the Under Review set on Your desk. Review the suggested task and the Goes to recipient. Rina suggests Report for invoice numbers containing IPC and For SRV otherwise. Use Later to leave an invoice in Under Review. Save the reviewed set, then press Start on Rina's card.\n   - **Edit (18.0.0 patch 372).** Each row has **Edit**: a small pop-up inside the AI Office for invoice no., invoice date, value, invoice name (Auto name), task, Send to, details and note. It saves straight to the invoice (still Under Review) without opening the Invoice System.\n   - **Invoice scans (18.0.0 patch 372).** Start opens Rina's scan list in the saved order (vendor A-Z, PO, invoice date). Press **Confirm and start**, then scan or paste the invoices into `12 - Tempory scan\\03 - INV` in that order. When the folder holds exactly the list count of new scans (Scan_N.pdf), the print helper renames them in order and moves them to `DC Files\\INVOICE`. A wrong count moves nothing and shows an alert. Then Sami sorts each invoice as saved (For SRV or Report). Same scanning mechanism as SRV Releases, but a different list and folder: INV scans happen at the START (Reception -> Under Review, folder 03 - INV); SRV scans happen at the END after CEO Approval (folder 05 - SRV -> With Accounts). See [[SRV Releases]]. Works on the primary office PC; elsewhere Rina only watches DC Files\\INVOICE for the exact names.\n   - **PO pull-out (18.0.0 patch 372).** Right after every Rina collection, Sami checks each collected PO in Progress-PO. Active ones print as a Daily PO Pull-out list on THE NEW BLACK (Irwin's USB printer) and are marked Inactive. No button needed. A later collection the same day prints its own list.\n   - **Payments (18.0.0 patch 374).** Accounts' payment emails are saved in OneDrive `DC Files\\Email`. Ask IRIS `payment <vendor or PO>` or `was PO 56533 paid`, or use Other actions > Payments. Each cheque / bank transfer shows PO, vendor, cheque no., amount, release date and the matched invoices (Matched / Check amount / Not matched), with PDF, WhatsApp and Save. Report only: Accounts marks invoices Paid.\n   - **Payments in the PO view (18.0.0 patch 375).** In IBA Information and IRIS folders, each paid invoice row shows a green `Paid · Cheque N · date · QAR x` line, and the preview has a **PAY** button next to INV and SRV that opens the cheque or bank receipt PDF in the same pane. The emails are read automatically in the background (shortly after opening and every 30 minutes). IRIS words cheque, bank transfer, payment and `was PO N paid` open the Payments report; the Outlook report runs only when you say outlook. (18.0.0 patch 376) The first read of all emails takes a few minutes on Irwin's PC; later only new emails. PAY with no match yet reads the emails on click and says why. Payments are read only on Irwin's PC (print helper + OneDrive Email folder). (18.0.0 patch 377) Irwin's PC shares the matched list (system_settings/pay_email_v1); people allowed in Skill access > **Payments (cheque / bank proof)** (Super Admin only until Irwin adds CEO, COO or others) see the Paid line in IBA Information, and their PAY PDF shows the receipt in the same preview pane (never a new tab), read with their Microsoft sign-in. (18.0.0 patch 384) IBA Information / IRIS invoice rows have **Edit** instead of Open: invoice no., date, value, amount paid, INV / SRV PDF names, details and note are edited and saved right there (history line \"Edited in IBA Office\"), without opening the Invoice System. The big IRIS orb stays in the middle while the folders show; it gets small when a list or PDF opens. (18.0.0 patch 382) Returned bell (\"Tell me when they act\"): an invoice comes back only once. Got it, Got all or Print ESN removes it for good; it also goes away by itself when the invoice moves on again (In Process, CEO Approval ...), when you moved it yourself, or when the invoice is deleted. (18.0.0 patch 381) In IBA Information and IRIS folders the PO folders and PO tabs are listed highest PO number first (newest) down to the lowest (oldest). (18.0.0 patch 380) The receipt is taken straight out of the saved email in OneDrive `DC Files\\Email`, so their own folder path does not matter; share DC Files > Email with them (View only) once. No need to save receipt PDFs separately. (18.0.0 patch 378) Paid invoices show a green PAID badge and a green edge on the row. (18.0.0 patch 379) Everyone with AI Office access (Skill access IBA Office) gets the full IBA Information (folders, PO tabs, totals, preview) without an extra sign-in.\n4. **Route.** Sami sends For SRV invoices to the designated site contact and Report invoices to Gio by default. Confirm the actual recipient shown by the app before starting. The app records the assignment in invoice history.\n\nSources: Invoice 18.0.0 PATCH.txt and js/iba-office.js (Reception collection, Under Review set, and Sami routing)."
 },
 {
  "id": "rina-collection",
  "title": "Rina collection",
  "who": "super",
  "status": "ready",
  "links": [],
  "words": "",
  "text": "In AI Office, enter `rina collect` to start collection or `rina collect po 67486` to target one PO. Replace the example number with the PO you want.\n\nIf an entry is held, check Needs your answer for the reason. For a missing PO, use Add PO now to open the same form used in Invoice Entry. Use Check again after resolving the issue.\n\nAutomatic collection runs **Saturday to Thursday** (every day except Friday), 4:00–4:30 PM Qatar time. From 8:00–9:00 AM it catches up on earlier entries still marked **New Entry**. If the office was not open at 4 PM, Rina still collects today's entries made before 4:30 PM as soon as the office is open, until 6:00 PM (18.0.0 patch 286; patch 393: the catch-up stops at 6:00 PM, and all bot automation runs only on Irwin's office PC (the primary session), 8:00 AM to 6:00 PM Qatar, Saturday to Thursday. The home PC, the phone and after-hours do nothing). Keep AI Office open in a visible signed-in Super Admin tab with automatic collection enabled. Use Collect now for a manual run.\n\n**One PO not found (18.0.0 patch 303).** If the PO is not on your Reception list, Rina reads that PO's Job Records directly and says why: no Reception entry yet, already converted (with the invoice status), archived, or New Entry with someone else's attention (type `yes` to collect it anyway). If you typed the PO wrong, she suggests the closest PO on your list, e.g. 67319 -> \"Did you mean PO 67619?\".\n\n**Copy the invoice no. for the SRV (18.0.0 patch 304).** In Rina's Under Review set each Inv no. has a **Copy** button. In the command box type `copy inv 67619` (also `copy invoice no for po 67619`): it copies that PO's invoice no. (Reception entry or open invoice first) and lists any other invoice nos. on the PO with their own Copy buttons. Short forms (18.0.0 patch 306), in the command box **or the IRIS ask box**: `copy 67619`, `srv 67619`, `inv no 67619`. **My Desk** (patch 306): every invoice card has **Copy inv no.**, and Irwin gets a **SRV for any PO** box on top: type a PO, press Find, Copy the number you need (works for POs that are not in your tasks). In an **IRIS** invoice preview, the title (PO · INV-xx · invoice no.) has a **Copy inv no.** button. After **Start** (18.0.0 patch 305) the numbers stay copyable on Rina's card: each row of \"working on your set\" and every PO under **History · finished sets** has a Copy button.\n\n**Under Review (18.0.0 patch 307).** Type `under review` (or `open under review`) in the command box or the IRIS ask box: Rina's Under Review set opens. Each row has **Open**: the invoice opens in Invoice Entry to fill in details (press Update), then **Back to Office**. Type `help` or `commands` to see every command as buttons. \n\nSami must never learn or send a **For SRV** assignment to Reception staff. If a previously saved review set contains such an assignment, review the recipient and save again before running it."
 },
 {
  "id": "summary-review",
  "title": "Summary Review",
  "who": "super",
  "status": "ready",
  "links": [
   "AI Office summary commands",
   "Print summary notes",
   "AI Office",
   "CEO Approval"
  ],
  "words": "Rafi summary set close closing saturday every 2 weeks business week combine vendor CEO Approval summary note single hold old note rename print",
  "text": "Rafi makes one summary set **every 2 business weeks** (18.0.0 patch 383). This replaces the old monthly 14th lock, the 8/18/28 review days and the \"Finalize today's set\" extra run.\n\n## When (Qatar time)\n\n- The business week is **Saturday to Thursday**. Friday is off.\n- **Week 1** of a month is the days from the 1st up to the first Friday. If the month starts on a Wednesday, week 1 is only Wednesday and Thursday. Every Saturday starts a new week.\n- Rafi **closes the set on the Saturday that starts week 3 and the Saturday that starts week 5**. Example December 2026: week 1 = Tue 1 to Thu 3, week 2 = Sat 5 to Thu 10, closing **Sat 12 Dec**, then **Sat 26 Dec**. Days after week 4 go into the next month's first close (January 2027: Sat 16 Jan).\n- If AI Office was not open on the closing Saturday, Rafi makes the set the next time it opens with fresh data.\n\n## What Rafi does on closing day\n\n1. Collects **every invoice in CEO Approval** and groups them by vendor.\n2. A vendor with **2 or more** invoices gets **one new summary note**: `<vendor, first 16 letters> dd-Mon-yyyy` (the closing date). Older summary notes of that vendor still on hold in CEO Approval are **merged** into it, and the old note names are removed (they never show as Previous).\n3. A vendor with **only one** invoice is **left untouched** (it may go to the CEO on its own).\n4. A vendor whose invoices already share one note and got nothing new keeps that note.\n5. Rafi puts the set in **Needs your answer → Review the set** (also Rafi card **Summary set**, or type `summary set`).\n\n## What you do\n\n1. Review each vendor group: invoices, amounts, the old note(s) and the new name.\n2. Press **Save**. Rafi checks every invoice again: anything no longer in CEO Approval is left out. The new note name is written on each invoice (history: \"Combined into summary note ... by Rafi\"), and empty old note names are removed.\n3. **Start printing** on each group works the **same Saturday** right after Save. Choose **A4 Color**, check the paper, then confirm it printed.\n- **CEO list (18.0.0 patch 387):** Rafi card **CEO list** (or type `ceo list`) shows every CEO Approval invoice by vendor in two tabs: **Combine** (vendor has 2 or more: keep them for the combined summary note) and **Single** (only one: it can go to the CEO on its own). **Print this tab** prints a plain A4 list with a tick column to sort the papers.\n- **Any day on your command:** type `collect summary now` (or press **Collect again** / **Make the set now** in the Summary set window). Rafi collects the CEO Approval invoices right away and shows which vendors can be combined, named with today's date. You still review and Save before anything changes.\n- The set is saved for every PC (system_settings/office_sum_close), not only in one browser.\n\n## Current and Previous\n\nThe new combined note is the Current note. Previous = the same vendor's most recent earlier note that has invoices, all of them already With Accounts or Paid (checked against the live records). A note with no invoices (no data) is never used, and neither is a note with an invoice still on hold. Merged (removed) notes are never used as Previous.\n\nFor progress invoices, print the **Per PO** reference only for a progress PO with a known PO value, a positive current payment below the PO value, and a positive previous amount supported by other With Accounts or Paid invoices on that PO. Show **Previous**, **This note**, and **Total**.\n\nUse [[AI Office summary commands]] for the manual Batch Entry way and [[Print summary notes]] for the print layout. See [[AI Office]] and [[CEO Approval]]."
 },
 {
  "id": "ai-office-summary-commands",
  "title": "AI Office summary commands",
  "who": "super",
  "status": "ready",
  "links": [
   "Summary Review",
   "Batch Entry and summary notes",
   "AI Office",
   "Office commands",
   "Print summary notes",
   "CEO Approval"
  ],
  "words": "AI Office batch summary SUM CEO Approval print current previous",
  "text": "## Manual Batch Entry and saved summary notes\n\n**18.0.0 patch 308.** Received **Report** invoices: type `open reports` (or open **My invoice tasks** > **Report** tab), pick the invoice with ↑/↓ and press Space: it saves as **In Process**, attention the COO (E.Ali). The batch list (`batch`, `batch list` or `call batch`) also lets **Prepare In Process** take Report invoices. **Patch 310:** every tab shows where Space sends the invoice (Report → In Process, Approved → In Process, SRV Done → In Process, In Process → CEO Approval) and each row shows the amount (QAR). New **Approved** tab (`open approved`) for For Approval invoices that came back Approved. **Patch 315:** My invoice tasks opens on IRIS first (orb + ask box). Type a PO, invoice no., vendor or site: the orb thinks, the tab cabinets light up with the scan line, then the tabs where it is show as coloured folders with the count. Click a folder: the full view (list + preview) opens on that tab, filtered to what you typed. The PDF preview uses one line on top (patch 316): INV/SRV switch, PO, page buttons, zoom, Print and Open full size, so the paper gets more room. **◉ Ask IRIS** goes back; **Open all tabs** skips IRIS; `open reports` / `open srv done` still open a tab directly. **Patch 317 (sorting hat):** press **A** on a selected invoice (Report, Approved, SRV Done or In Process tab) to send it **For Approval**. A Send to box opens: In Process picks the COO (E.Ali); the other tabs pick the engineer IRIS learned from your earlier invoices of the same site (same vendor first), otherwise you choose from the approvers. Enter sends, Esc cancels. The approval comes back to you in the **Approved** tab. After sending, **WhatsApp <name> (approval link)** opens WhatsApp to that person with the same message as the invoice system's approval reminder: \"An invoice is pending your approval\", PO, invoice no., vendor, amount and the approve link (port.iba.com.qa/invoice/?go=approve) (patch 318). When the PO is in none of your tabs (for example it was sent For Approval and is waiting for the engineer), IRIS says where it is now: status and who has it (patch 320), then opens it in the AI Office **IRIS** workspace (PO track card, preview) (patch 323). **Patch 322:** each tab shows where the invoice IS now in big letters and the Space step small underneath (Space → In Process); rows no longer show the arrow. When you search, the tabs that hold matches light up in their colour with a count badge; the open tab has a white frame and a small pointer. Typing a PO that is not in the open tab: IRIS says \"Not in <tab>. IRIS is searching deeper…\", goes back to the orb and the scan runs again over every tab. After a confirm the search text is selected so you just type the next PO. With a PO typed in the tab search and exactly one invoice found, Space confirms it and A sends it for approval straight from the search box (before patch 317 Space there only typed a space, so nothing was saved). The result shows as a big green ✓ or red ✗ line under the list. Space/A saves to the real invoice record (status, attention, Active Task, history), the same record Invoice Entry shows. Earlier: the search box looked in every tab at once: the IRIS cabinet scan runs over the tabs, then the matches show in the IRIS folder tree, one coloured folder per tab (Report → In Process · 2 found, …; patch 314), no need to open a tab. Space on a match saves it as that tab's next step; clicking a tab clears the search and shows that tab's list.\n\nUse these commands for the existing manual workflow and summaries already saved in the invoice system. For the separate locked Rafi workflow from patch 209, see [[Summary Review]].\n\n1. Type `add PO 66447 to batch`. Review invoice numbers, vendors, amounts, status and Attention, then tick the exact rows. Paid and With Accounts invoices are excluded from the open batch picker. Repeat for more POs. The list lasts for the current page session.\n2. Type `batch list`. Choose Prepare In Process or Prepare CEO Approval for eligible rows. Review the staged rows and set Status and Attention before saving in [[Batch Entry and summary notes]].\n3. Move eligible rows to Summary or use `prepare summary for PO 66447` to select them directly. Prepare SUM notes applies the existing SUM button to the selected rows. Verify the vendor/date label and save as For Summary.\n4. Return to AI Office and type `start summary printing`. Printing checks that every saved group matches the selected invoices and uses the same vendor’s latest eligible With Accounts or Paid note as Previous. Choose A4 Color in the print dialog. If it is cancelled or the printer fails, run the print command again after checking the printer.\n5. Compare the paper with the review list. Return to the queue and choose Prepare printed summaries for CEO Approval. Check the results, set CEO Approval and Attention, and save. This step rechecks the invoice status and note before staging.\n\nSee [[AI Office]], [[Office commands]], [[Print summary notes]], [[Summary Review]] and [[CEO Approval]].\n\nUse `open batch` to build the list from one panel. Search an exact PO, click **Add** beside the intended invoice, then repeat for the next PO. Paid and With Accounts invoices are excluded. **Review batch list** opens the same running list and its Summary actions.\n\nUse `print today's summary notes` to review saved groups with today's Qatar date in the SUM name. It includes groups whose invoices are all in For Summary or CEO Approval. Review the Current and Previous notes, untick groups you do not want, then click **Print all** and choose **A4 Color**. The command works without a batch list and leaves invoice status untouched.\n\nUse `print waiting summary notes` to review saved groups from any date whose invoices are still in For Summary or CEO Approval. Nothing is selected at first. Tick the groups you need, review Current and Previous, then click **Start printing** and choose **A4 Color**. Groups with paid or With Accounts invoices are excluded. Printing does not change invoice status.\n\n`Rafi collect summary notes` opens Rafi’s review list for the same saved groups. Select only the notes to print. Rafi collects the list when asked. The browser print dialog is used to confirm printing.\n\nYou can also open **Bot tasks → Rafi → Summary notes**. Opening the review list gathers the currently waiting groups. Tick the groups you want and press **Start printing**.\n\nRafi automatically counts candidate summary groups from the existing AI Office data refresh. His card shows **Summary notes (count)** without a collect command. Opening the list verifies the latest groups and Previous notes before you select and print.\n\nThe regular way is Rafi's **Summary set** every 2 business weeks (closing Saturdays, all CEO Approval invoices of the same vendor combined into one note, singles left alone): see [[Summary Review]]. `summary set` (or `review next summary`) opens it. The commands above stay for manual work.\n\nRafi also puts waiting groups in **Needs your answer → Review the set**. **Later** dismisses the prompt for the current set of note names. **Summary notes** on his card still opens it. Printing starts from the review list after you choose the groups.\n\nOn Rafi’s **Needs your answer** card, use **Review the set → Save → Start**. Save holds the selected Current and Previous notes for this page session. Start rechecks membership and opens browser printing.\n\nFor progress invoices, use the [[Print summary notes#Per PO payment reference for progress invoices|Per PO payment reference]] so the Managing Director can update the running amount on the physical PO."
 },
 {
  "id": "invoice-system-skills",
  "title": "Invoice System skills",
  "who": "super",
  "status": "ready",
  "links": [
   "Summary Review",
   "AI Office",
   "Office commands",
   "Material transfers",
   "Print summary notes",
   "Batch Entry and summary notes",
   "SRV Releases"
  ],
  "words": "skills actions shortcuts invoice material inventory report access",
  "text": "Use these as references for IRIS in the Invoice System. Launch a skill through the app and use its prompts. Skill Access, role rules, and feature availability determine what a user can actually run. The phone exposes a smaller set of skills.\n\nSaved personal skills are tied to the signed-in account. Add an approved description to the vault if a personal skill should be documented. Keep personal prompts and presets scoped to their owner.\n\n## Add new\n\n- **Add new invoice** · `new_invoice` · Available subject to access settings. For Reception: opens the New invoice window in 4 steps. Type the PO and the site and vendor fill in; it warns if the invoice no. is already on the PO. Check and press Save invoice. No AI used.\n- **Add new job** · `new_job` · Available subject to access settings. Pick what the job is for and type the PO: the Add New Job form opens with vendor, vendor ID and site filled from the PO list. Check it and press Add. No AI used.\n- **Add new requisition** · `new_requisition` · Available subject to access settings. For Procurement: opens the New requisition window in 4 steps. Requisition no. and site, vendor optional, the requisition PDF, then pick who it goes to (Procurement on top). No AI used.\n- **New delivery** · `new_delivery` · Available subject to access settings. Opens the Inventory form for a Transfer (delivery to a site), Restock, Return or Usage, numbered and ready to fill in. No AI used.\n\n## My day\n\n- **My brief** · `brief` · Available subject to access settings. Today's tasks, inventory jobs and reminders.\n- **Remind me** · `remind_me` · Available subject to access settings. A reminder for yourself on a day you pick (Saturday, tomorrow 9am, 12 Nov, in 3 days). It pops up then and stays in your brief until you press Seen. You can also just type \"remind me Saturday about PO 66459 ...\". No AI used.\n- **IRIS notes** · `iris_notes` · Available subject to access settings. How-to notes IRIS answers from (Rina, routing, ESN printing, PO lookup and report, Summary Review). Ask \"how does ...\" or open the list.\n- **Screensaver now** · `screensaver` · Available subject to access settings. Starts the screensaver right away, without waiting for the minutes. Move the mouse or press a key to come back.\n- **Hide / show Dashboard charts** · `dash_charts` · Available subject to access settings. Open this skill from the Invoice System.\n\n## Find and track\n\n- **Where is my invoice?** · `inv_status` · Available subject to access settings · Phone available. Type the PO number or the vendor name. Each invoice says in plain words where it is now, who has it, for how long and what comes next, with a Remind button. No AI used.\n- **Receive delivery** · `receive_delivery` · Available subject to access settings · Phone available. Scan the barcode on the transfer paper (or type the TRF number), tick what arrived and confirm. Only what arrived goes into your site stock. Phones and tablets only.\n- **Find a transfer** · `transfer` · Available subject to access settings · Phone available. Asks for a transfer number, vehicle or item, then shows who must act next.\n- **Find a colleague** · `person` · Available subject to access settings · Phone available. Asks for a name, then shows position, site, mobile and email, with a button to message them.\n- **Site team** · `site_team` · Available subject to access settings. Pick a site and the positions you need (e.g. Site DC and Storekeeper) and get each person with mobile, email, WhatsApp and Message. No AI used.\n\n## Batch and payments\n\n- **Add to Batch** · `batch` · Super Admin. Asks for the POs, which status and which invoices, then puts them into Batch Entry. Leave the POs empty and pick a status to take every invoice in that status (e.g. all CEO Approval). With Accounts and Paid are left out unless you pick them.\n- **Month to Payments** · `pay_month` · Available subject to access settings. Pick a month and year: every invoice still With Accounts whose With Accounts date is in that month goes into the Payments list, ready to mark Paid. Only for people who can open Payments. No AI used.\n- **New entries to Batch** · `reception_batch` · Super Admin. Every reception New Entry waiting for you goes into Batch Entry as a new invoice: PO, invoice no., amount, invoice date and group filled in, the next invoice number on the PO, status Under Review, and +Del when the original PO is in the file. You can change any box. On Save each reception entry is closed as Converted to Invoice. POs not in POVALUE2.csv or the PO file yet are left out and listed. No AI used.\n- **Notes to Accounts** · `notes_to_acc` · Super Admin. Tick the Summary Notes the CEO approved: every invoice under them goes into Batch Entry as With Accounts with the note's SRV name (first 23 letters of the vendor + today). Invoices that already have an SRV name or are not CEO Approval are highlighted. Copy or download one row per SRV name to rename the scans. Nothing is saved until you press Save. No AI used. (Older Batch Entry way: it goes straight to With Accounts without the scan check. The normal AI Office way is My Invoice Tasks -> Summary Notes tab -> Space -> [[SRV Releases]].)\n- **Recent changes to Batch** · `recent` · Super Admin. Invoices moved to a status in a time window (e.g. CEO Approval this morning), into Batch Entry.\n- **Sort for CEO** · `ceo_sort` · Super Admin. Type the POs of the approved papers. Each one is sorted: Single (it can go to CEO Approval alone) or Summary later (the same PO or vendor has another invoice that is SRV Done, In Process, For Summary, Pending or On Hold; For SRV and other statuses do not count). Then one button puts only the singles in Batch Entry. No AI used. This is a manual triage skill. For the invoice membership and print gate in a locked Rafi run, see [[Summary Review]].\n- **Today to Batch** · `today_batch` · Super Admin. Every invoice that got the picked status today (Qatar time) goes into Batch Entry: Under Review, With Accounts, For Approval, CEO Approval, or all four. Up to 100 at a time. Nothing is saved until you press Save. No AI used.\n- **SRV Done to Batch** · `srv_batch` · Super Admin. Every invoice now in SRV Done (and only SRV Done) goes into Batch Entry, oldest PO first, up to 100 at a time, keeping its status. Summary notes are not part of this: they go from Print summary notes. Nothing is saved until you press Save. No AI used.\n\n## Approvals\n\n- **Approvals waiting** · `approvals_list` · Admin or Super Admin. Every invoice now in For Approval or CEO Approval, as one printable list grouped by who is approving (or by status / site). No AI used.\n- **Approval reminder (WhatsApp)** · `apv_wa` · Super Admin. Type a PO: every invoice of that PO waiting For Approval goes into one ready WhatsApp message to the person in Attention (or to the name you type), with the mobile approval link. WhatsApp opens with the text; you press Send. Never to the CEO. Also in the chat: \"send 12345\" or \"whatsapp 12345 to John\". No AI used.\n- **Mark urgent** · `urgent` · Admin or Super Admin. Lists every invoice now in For Approval as a table. Tick the ones to rush and press Mark urgent: they move to the approver's Urgent tab right away. (CEO Approval is signed on paper, so it is not listed.) No AI used.\n- **Stuck too long** · `stuck` · Super Admin. Every open invoice that has been in the same status longer than its days (7 unless you set another number per status), oldest first, with PO, vendor, site, value, days and who holds it. Open it in Invoice Entry to update or finish it, Remind the person (never the CEO), or Remove it to the Recycle Bin. No AI used.\n\n## Inventory\n\n- **Empty merged items** · `merge_clean` · Super Admin. Opens the Empty merged items window of Material Stock: the zero cards left behind by a merge, to review and delete. Only the empty card is removed, movement history stays.\n- **Photo names** · `photo_names` · Available subject to access settings. Add the file names of item photos you put in the OneDrive Photo folder (one, or a CSV list), search them, remove a typo. Browse Photo then offers them to everyone.\n- **Site stock** · `site_stock` · Site Stock access. Open this skill from the Invoice System.\n\n## Reports and lists\n\n- **With Accounts list** · `xl_wa` · Super Admin. Invoices that became With Accounts this morning (until 12:00) or this afternoon. Copy for Excel or Download CSV, with the SRV name. One row per SRV name.\n- **Under Review list** · `xl_ur` · Super Admin. Invoices that became Under Review this morning (until 12:00) or this afternoon. Copy for Excel or Download CSV, with the invoice name. One row per invoice name.\n- **PO report** · `po_report` · Available subject to access settings. Asks for a PO number, then shows the PO value, invoiced, paid and remaining, every invoice and where it is now. Print or Excel from the card. No AI used.\n- **Print summary notes** · `sn_print_all` · Super Admin. Every summary note whose invoices are in CEO Approval, each with the same vendor's previous note picked for you, printed in one go (one A4 page per note). \"Add to Batch Entry\" there sends the CEO Approval invoices of the ticked summary notes only (no other status; SRV Done has its own skill). No AI used.\n- **Print Dashboard report** · `dash_print` · Available subject to access settings. Open this skill from the Invoice System.\n- **Site list by status** · `site_list` · Super Admin. Pick a site (or all sites) and a status - For SRV by default - and get a printable list: PO, invoice, vendor, value, who has it and days. Each site on its own page. No AI used.\n- **Weekly report** · `weekly` · Super Admin. The meeting report by site: For SRV, For Approval, On Hold, Pending, Unresolved, IPC Application, IPC Processed, Report, sites to sort out and PO Close Out. Print or PDF.\n\n## LPO and PO file\n\n- **Find LPO** · `find_lpo` · Super Admin. Search the LPO PDFs (Proc - LPO folder) by PO, vendor, site or type of work, then open it or send the link by Email or WhatsApp.\n- **LPO emails** · `lpo_mail` · Available subject to access settings. Type PO numbers: one Outlook email per PO to the vendor (email from Vendors.csv), subject and body filled from the PO list and Site.csv. Attach the LPO and send.\n- **PO pull-out list** · `po_pull` · Super Admin. Original POs to take out of your paper file: added with +Del / the folder button, or type PO numbers in the box. Optional Given to name makes an Original PO job (PO Revision). Tick Pulled, then Proceed: ticked POs become Inactive and the list is cleared.\n\n## Admin tools\n\n- **Access check** · `access_check` · Super Admin. Every user with the pages and buttons the system gives them (Invoice Management, Entry, Records, Payments, Dashboard, Financial Report, Stock, skills), and anything a non-Super-Admin should not have. Nothing is saved.\n- **Database check** · `dbcheck` · Super Admin. Checks the Firebase indexes the system relies on to keep downloads small, and shows the rule to add for any that are missing. Each check reads about 1 KB.\n- **Skill access** · `skill_access` · Super Admin. Choose who can use each assistant skill: as built, everyone, or only some positions / named people. Saved for everyone.\n- **Vacation hand-overs** · `handover` · Super Admin. Who the system treats as on vacation now, and the recent automatic hand-overs. Undo puts the tasks back to the person (only those still with the receiver).\n\nSee [[AI Office]], [[Office commands]], [[Material transfers]], [[Print summary notes]] and [[Batch Entry and summary notes]]."
 }
];
    // 18.0.0 patch 177: role notes (personality, how IRIS thinks, examples) are for the AI only
    var NOTES = ALL.filter(function (n) { return !n.role; });
    var CORE = ALL.filter(function (n) { return !!n.role; });
    var BUILT = '2026-11-29 18:27 UTC';

    function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    function isSuper() {
        try {
            var n = (typeof currentApprover !== 'undefined' && currentApprover && currentApprover.Name) || '';
            var s = (typeof SUPER_ADMIN_NAME === 'string' && SUPER_ADMIN_NAME) || 'Irwin';
            return !!n && n.trim().toLowerCase() === s.trim().toLowerCase();
        } catch (_) { return false; }
    }
    function visible() { var sup = isSuper(); return NOTES.filter(function (n) { return n.who === 'all' || sup; }); }
    function byId(id) { return visible().filter(function (n) { return n.id === id || n.title.toLowerCase() === String(id).toLowerCase(); })[0] || null; }

    // ---- matching: words of the title count 3x, extra words 2x, text 1x; rare words count more ----
    var STOP = ('a an the and or of to in on for with by at from is are was be it this that these those i me my we our you your do does did ' +
        'how what when where why which who can could should would will use using about show tell give please iris note notes there here then ' +
        'if as so not no yes get got make made have has need want work works working step steps way guide explain help').split(' ');
    var STOPSET = {}; STOP.forEach(function (w) { STOPSET[w] = 1; });
    function stem(w) { return w.replace(/(?:ing|ed|es|s)$/, '').replace(/(.)\1$/, '$1'); }
    function toks(s) {
        return String(s || '').toLowerCase().replace(/\[\[|\]\]/g, ' ').replace(/[^a-z0-9]+/g, ' ').split(' ')
            .filter(function (w) { return w.length > 1 && !STOPSET[w] && !/^\d+$/.test(w); }).map(stem);
    }
    var IDX = null;
    function index() {
        if (IDX) return IDX;
        var df = {};
        var docs = NOTES.map(function (n) {
            var w = {};
            toks(n.text).forEach(function (t) { w[t] = Math.max(w[t] || 0, 1); });
            toks(n.words).forEach(function (t) { w[t] = Math.max(w[t] || 0, 2); });
            toks(n.title).forEach(function (t) { w[t] = 3; });
            Object.keys(w).forEach(function (t) { df[t] = (df[t] || 0) + 1; });
            return { n: n, w: w, title: toks(n.title) };
        });
        IDX = { docs: docs, df: df, N: NOTES.length };
        return IDX;
    }
    function find(text, limit) {
        var q = toks(text);
        if (!q.length) return [];
        var ix = index(), sup = isSuper(), seen = {};
        q = q.filter(function (t) { if (seen[t]) return false; seen[t] = 1; return true; });
        var out = ix.docs.filter(function (d) { return d.n.who === 'all' || sup; }).map(function (d) {
            var s = 0, hits = 0, titleHits = 0;
            q.forEach(function (t) {
                var wt = d.w[t];
                if (!wt) return;
                hits++;
                if (d.title.indexOf(t) !== -1) titleHits++;
                s += wt * (1 + Math.log((ix.N + 1) / (ix.df[t] || 1)));
            });
            var allTitle = d.title.length && d.title.every(function (t) { return q.indexOf(t) !== -1; });
            return { note: d.n, score: s / Math.sqrt(q.length), hits: hits, titleHits: titleHits, allTitle: allTitle };
        }).filter(function (r) { return r.hits; }).sort(function (a, b) { return b.score - a.score; });
        return out.slice(0, limit || 3);
    }
    // should IRIS answer from a note straight away (no AI)?
    var HOWISH = /\b(?:how|who (?:marks?|signs?|approves?|pays?|must|does|can)|what(?:'s| is| does| do)|explain|guide|steps?|procedure|process|meaning|means?|why|where do|where can|when do|rules?|tutorial|teach)\b/i;
    function ask(text) {
        var t = String(text || '').trim().toLowerCase().replace(/[?!.]+$/, '');
        if (!t || !NOTES.length) return null;
        if (/^(?:(?:show|open|list)\s+(?:me\s+)?)?(?:all\s+|the\s+)?(?:iris\s+)?(?:notes|brain|knowledge)$|^iris\s+(?:notes|brain|knowledge)$|^what do you know$/.test(t)) return { list: true };
        var words = t.split(/\s+/).length;
        var num = /\d{4,}/.test(t);
        var how = HOWISH.test(t);
        if (num) return null; // "show me PO 12345" / "make a report for PO 12345" = the real card, not a how-to
        var best = find(t, 3);
        if (!best.length) return null;
        var b = best[0], second = best[1];
        var clear = !second || b.score >= second.score * 1.25;
        var more = best.slice(1).filter(function (r) { return r.hits >= 2 && r.score >= 3.5; }).map(function (r) { return r.note.id; });
        if (b.allTitle && (how || words <= 6)) return { id: b.note.id, more: more };
        if (how && b.hits >= 2 && b.score >= 6 && clear) return { id: b.note.id, more: more };
        if (how && b.titleHits >= 1 && b.score >= 5 && clear) return { id: b.note.id, more: more };
        if (words <= 4 && b.hits >= 2 && b.score >= 6 && clear) return { id: b.note.id, more: more };
        return null;
    }
    // the 1-2 notes that fit this question, as plain text for the AI (nothing when none fit)
    function prompt(text) {
        var best = find(text, 2).filter(function (r) { return r.hits >= 2 && r.score >= 4; });
        if (!best.length) return '';
        return 'IRIS notes (procedures written by the Super Admin; follow them for how-to questions; a PLANNED note describes something not built yet, say so):\n' +
            best.map(function (r) { return '## ' + r.note.title + (r.note.status === 'planned' ? ' (PLANNED, not built yet)' : '') + '\n' + r.note.text.slice(0, 1600); }).join('\n\n');
    }

    // 18.0.0 patch 177 (martin): IRIS personality + common-sense rules with every AI answer, plus the
    // closest Q:/A: examples so the tone is copied. Only for the people the note is for (iris-who).
    function core(text) {
        var sup = isSuper(), out = [];
        var mine = CORE.filter(function (n) { return n.who === 'all' || sup; });
        mine.filter(function (n) { return n.role === 'always'; }).forEach(function (n) {
            out.push('## ' + n.title + '\n' + n.text.replace(/^Sent to the AI[^\n]*\n+/i, '').slice(0, 2600));
        });
        var pairs = [];
        mine.filter(function (n) { return n.role === 'example'; }).forEach(function (n) {
            var q = null;
            n.text.split('\n').forEach(function (ln) {
                var m = ln.match(/^\s*Q:\s*(.+)$/i), a = ln.match(/^\s*A:\s*(.+)$/i);
                if (m) q = m[1].trim();
                else if (a && q) { pairs.push({ q: q, a: a[1].trim() }); q = null; }
            });
        });
        if (pairs.length) {
            var qt = toks(text);
            var scored = pairs.map(function (p, i) {
                var pt = toks(p.q + ' ' + p.a), s = 0;
                qt.forEach(function (t) { if (pt.indexOf(t) !== -1) s++; });
                return { p: p, s: s, i: i };
            }).sort(function (a, b) { return b.s - a.s || a.i - b.i; }).slice(0, 4);
            out.push('## Examples of the reply style (copy the tone only; the facts in them are made up, always use the tools)\n' +
                scored.map(function (r) { return 'User: ' + r.p.q + '\nIris: ' + r.p.a; }).join('\n\n'));
        }
        return out.join('\n\n');
    }

    // ---- small markdown for the card ----
    function inline(s) {
        var h = esc(s);
        h = h.replace(/`([^`]+)`/g, '<code>$1</code>');
        h = h.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
        h = h.replace(/\[\[([^\]|#]+)(?:[#|]([^\]]*))?\]\]/g, function (_, t, alias) {
            var n = byId(t.trim());
            var label = esc(alias || t.trim());
            return n ? '<button type="button" class="iba-know-link" data-know-open="' + esc(n.id) + '">' + label + '</button>' : '<span class="iba-know-nolink">' + label + '</span>';
        });
        return h;
    }
    function mdHtml(text) {
        var lines = String(text || '').split('\n'), out = [], list = null, para = [];
        function flushP() { if (para.length) { out.push('<p>' + inline(para.join(' ')) + '</p>'); para = []; } }
        function flushL() { if (list) { out.push('<' + list.tag + '>' + list.items.map(function (i) { return '<li>' + inline(i) + '</li>'; }).join('') + '</' + list.tag + '>'); list = null; } }
        lines.forEach(function (ln) {
            var l = ln.trim(), m;
            if (!l) { flushP(); flushL(); return; }
            if ((m = l.match(/^#{1,6}\s+(.*)$/))) { flushP(); flushL(); out.push('<h4>' + inline(m[1]) + '</h4>'); return; }
            if ((m = l.match(/^[-*]\s+(.*)$/))) { flushP(); if (!list || list.tag !== 'ul') { flushL(); list = { tag: 'ul', items: [] }; } list.items.push(m[1]); return; }
            if ((m = l.match(/^\d+[.)]\s+(.*)$/))) { flushP(); if (!list || list.tag !== 'ol') { flushL(); list = { tag: 'ol', items: [] }; } list.items.push(m[1]); return; }
            if (/^(?:sources?|source):/i.test(l)) { flushP(); flushL(); out.push('<p class="iba-know-src">' + inline(l) + '</p>'); return; }
            flushL(); para.push(l);
        });
        flushP(); flushL();
        return out.join('');
    }
    function badge(n) { return n.status === 'planned' ? '<span class="iba-know-badge is-plan">Planned · not ready yet</span>' : ''; }
    function html(data) {
        var x = data || {};
        if (x.list) {
            var v = visible();
            return '<div class="iba-ai-card-head"><i class="fa-solid fa-brain"></i> IRIS notes<span class="iba-ai-badge is-plain">' + v.length + '</span></div>' +
                (v.length ? '<div class="iba-know-list">' + v.map(function (n) {
                    var ls = n.text.split('\n').map(function (l) { return l.trim(); }).filter(function (l) { return l && !/^#/.test(l) && !/^(?:sources?|related)\s*:/i.test(l) && !/^[-*]\s*\[\[/.test(l); });
                    var first = (ls.filter(function (l) { return !/^(?:[-*]|\d+[.)])\s/.test(l); })[0] || ls[0] || '')
                        .replace(/^(?:[-*]|\d+[.)])\s+/, '').replace(/\*\*|`/g, '').replace(/\[\[([^\]|#]+)(?:[#|][^\]]*)?\]\]/g, '$1');
                    if (first.length > 110) first = first.slice(0, 108).replace(/\s+\S*$/, '') + '…';
                    return '<button type="button" class="iba-know-row" data-know-open="' + esc(n.id) + '"><b>' + esc(n.title) + '</b>' + badge(n) + '<small>' + esc(first) + '</small></button>';
                }).join('') + '</div>' : '<p class="iba-ai-empty">No notes yet.</p>') +
                '<p class="iba-know-src">From the Iris Knowledge notes, updated ' + esc(BUILT) + '. Ask "how does …" and I answer from these.</p>';
        }
        var n = byId(x.id);
        if (!n) return '<div class="iba-ai-card-head"><i class="fa-solid fa-brain"></i> IRIS notes</div><p class="iba-ai-empty">That note is not open for you.</p>';
        var more = (x.more || []).map(byId).filter(function (m) { return m && m.id !== n.id; });
        return '<div class="iba-ai-card-head"><i class="fa-solid fa-brain"></i> ' + esc(n.title) + badge(n) + '<span class="iba-ai-head-actions"><button type="button" class="iba-ai-mini" data-know-list title="All IRIS notes"><i class="fa-solid fa-list"></i> All notes</button></span></div>' +
            '<div class="iba-know-body">' + mdHtml(n.text) + '</div>' +
            (more.length ? '<p class="iba-know-also">Also: ' + more.map(function (m) { return '<button type="button" class="iba-know-link" data-know-open="' + esc(m.id) + '">' + esc(m.title) + '</button>'; }).join(' ') + '</p>' : '') +
            '<p class="iba-know-src">From IRIS notes</p>';
    }

    // one small style block (the assistant panel is dark glass)
    function css() {
        if (document.getElementById('iba-know-css')) return;
        var s = document.createElement('style');
        s.id = 'iba-know-css';
        s.textContent =
            '.iba-know-body{font-size:13px;line-height:1.5}.iba-know-body h4{margin:10px 0 4px;font-size:13px;color:#e6c46a}' +
            '.iba-know-body p{margin:6px 0}.iba-know-body ul,.iba-know-body ol{margin:6px 0;padding-left:20px}.iba-know-body li{margin:3px 0}' +
            '.iba-know-body code{background:rgba(255,255,255,.1);padding:1px 5px;border-radius:4px;font-size:12px}' +
            '.iba-know-link{background:none;border:0;border-bottom:1px dashed currentColor;color:#7cc4ff;padding:0;font:inherit;cursor:pointer}' +
            '.iba-know-src{opacity:.55;font-size:11px;margin:8px 0 0}.iba-know-also{font-size:12px;margin:8px 0 0}' +
            '.iba-know-badge{display:inline-block;margin-left:8px;padding:1px 8px;border-radius:999px;font-size:10.5px;font-weight:600;vertical-align:middle}' +
            '.iba-know-badge.is-plan{background:rgba(230,180,60,.18);color:#f0c560;border:1px solid rgba(230,180,60,.45)}' +
            '.iba-know-list{display:flex;flex-direction:column;gap:6px;margin-top:6px}' +
            '.iba-know-row{display:block;text-align:left;width:100%;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1);border-radius:8px;padding:8px 10px;color:inherit;font:inherit;cursor:pointer}' +
            '.iba-know-row:hover{background:rgba(255,255,255,.1)}.iba-know-row b{font-size:13px}.iba-know-row small{display:block;opacity:.65;font-size:11.5px;margin-top:2px}';
        (document.head || document.documentElement).appendChild(s);
    }
    css();

    window.ibaKnow = { notes: function () { return visible().slice(); }, find: find, ask: ask, prompt: prompt, core: core, html: html, built: BUILT, count: NOTES.length };
})();
