// Cellbound lore (The Broken Pact). DOM-free: runs in the browser, the tests and the multiplayer server.
// The one place for player-facing history: civilisations, ages, places, people, creatures, documents, artefacts,
// skill traditions and open mysteries, plus the ruins you can read in the world and what each NPC believes.
// Only PUBLIC lore lives here. The developer-only truth is in docs/LORE_BIBLE.md and must never be copied in.
// Discoveries are stored once per player in player.lore { id: time } and never repeat.
'use strict';

const CIVS = {
  vaelthar: { name: 'Vaelthar', color: '#d0502a', alt: '#c89040', sym: 'flames', short: 'the winged people of the peaks and the forge' },
  durnakai: { name: 'Durnakai', color: '#8a909a', alt: '#d8a040', sym: 'mountain', short: 'the stone-skinned builders of the deep' },
  sylvaren: { name: 'Sylvaren', color: '#3a8a5a', alt: '#5ad0c0', sym: 'antlers', short: 'the antlered keepers of the wild' },
};
const LORE_CATS = [
  ['civ', 'Civilisations'], ['era', 'History'], ['place', 'Places'], ['person', 'People'], ['creature', 'Creatures'],
  ['document', 'Documents'], ['artefact', 'Artefacts'], ['craft', 'Crafts and traditions'], ['mystery', 'Unresolved mysteries'],
];
// on: what unlocks it (any one). spot:<id> read a ruin · kill:<monster> first kill · item:<id> first time owned ·
// talk:<npc> the "old days" talk · quest:<id> quest finished · stage:<quest>:<n> quest reached a stage ·
// level:<skill>:<n> skill level · vigil a reliquary opened · start a new adventurer.
// hint: shown on a locked entry, so players know roughly where to look without spoilers.
const LORE = {
  // ---------- civilisations ----------
  civ_vaelthar: { cat: 'civ', civ: 'vaelthar', title: 'The Vaelthar', on: ['spot:crown_tablet', 'spot:ash_banner', 'stage:pact_embers:2', 'level:smithing:35'], hint: 'Look for old fire in the south-east.',
    text: 'Great winged, scaled people of the peaks and fire-vents. They mastered heat and rare minerals, and many of the strongest metals were theirs first. They hold that a people survives through strength, ambition and change, and that progress asks for sacrifice. After the Breaking most withdrew to far mountain holds. Some want their old lands back. Others think humans have earned a chance.' },
  civ_durnakai: { cat: 'civ', civ: 'durnakai', title: 'The Durnakai', on: ['spot:bellstone', 'spot:delve_gears', 'stage:pact_beneath:2', 'level:mining:35'], hint: 'Miners sometimes strike worked stone.',
    text: 'Huge, slow, stone-skinned folk who built kingdoms underground long before humans raised a wall. Master builders, miners and engineers: many old roads, tunnels and walls in Mireholt are theirs. They say everything that lasts must stand on strong foundations, and that the Vaelthar took from the world without counting the cost. After the Breaking they sealed their cities. Now miners are knocking on those seals.' },
  civ_sylvaren: { cat: 'civ', civ: 'sylvaren', title: 'The Sylvaren', on: ['spot:mire_shrine', 'spot:grove_stag', 'stage:pact_wilds:2', 'level:woodcutting:35', 'level:fishing:35'], hint: 'The fens and old woods remember them.',
    text: 'Tall antlered people of forest, fen and river, long-lived and slow to trust. They kept the balance between growing peoples and the land that fed them, and they believe no people outlives the ground it stands on. After the Breaking they withdrew into the deep woods. Some see humans as the next blight. Others quietly watch over human villages.' },
  // ---------- history ----------
  era_origins: { cat: 'era', title: 'The Age of Origins', on: ['stage:pact_echoes:2', 'talk:archivist'], hint: 'Someone in Brackenford collects old stories.',
    text: 'Long before any human village, three peoples shared Mireholt: the Vaelthar in the peaks, the Durnakai beneath them, the Sylvaren in the wild. As they grew, so did their quarrels over land and stone and water.' },
  era_concord: { cat: 'era', title: 'The First Pact', on: ['spot:isle_pactstone', 'stage:pact_echoes:3'], hint: 'The stones of Brackenford are older than the village.',
    text: 'After generations of feuding the three peoples swore the First Pact on a neutral shore. Peaks, fire and metal to the Vaelthar; the deep, stone and building to the Durnakai; forest, water and beast to the Sylvaren. They would trade, some grounds would belong to no one, and no people would ever own all of Mireholt. Centuries of peace followed, and their greatest works were raised together.' },
  era_breaking: { cat: 'era', title: 'The Breaking', on: ['quest:pact_echoes', 'spot:ash_bones'], hint: 'The ash lands east of Brackenford were not always ash.',
    text: 'About twelve hundred years ago a rare living mineral, Veinlight, was found beneath ground all three peoples guarded. The Vaelthar wanted it for their forges; the Durnakai feared it would bring their halls down; the Sylvaren feared for the land. A dig began in secret. Then came the Deepfire: halls fell in, the east burned, poison ran into the fens. Each people blamed another, and the Pact broke in war.' },
  era_silence: { cat: 'era', title: 'The Age of Silence', on: ['spot:brk_memorial', 'quest:pact_beneath'], hint: 'Brackenford remembers its founders.',
    text: 'The elder peoples withdrew. Humans came by sea and settled the empty lands, building on old foundations and using old metals without knowing whose they were. In time the Vaelthar, Durnakai and Sylvaren became fireside tales.' },
  era_return: { cat: 'era', title: 'The Age of Return', on: ['start'], text: 'You arrive in unsettled times. Miners break into sealed passages, old ruins hum, strange creatures walk the fens and the ash. People in Brackenford say something is waking.' },
  // ---------- places ----------
  place_firstlight: { cat: 'place', title: 'Firstlight Isle', on: ['spot:isle_pactstone', 'spot:isle_carving', 'talk:isle_varga'], hint: 'Where every adventurer lands.',
    text: 'Newcomers learn their trade here. Long before, it was the Meeting Shore: neutral ground where envoys of the three peoples met, and where the First Pact was sworn. Weathered marks still sit on its oldest stones.' },
  place_brackenford: { cat: 'place', title: 'Brackenford and Tharrowmeet', on: ['spot:brk_stones', 'talk:maeve'], hint: 'Read the old stones near the square.',
    text: 'Brackenford\'s founders chose the ford because roads already met there. They were building on Tharrowmeet, a trading town where Vaelthar, Durnakai and Sylvaren lands touched. Its foundations lie under the square, the cottages and the inn.' },
  place_bellstone: { cat: 'place', title: 'The Bellstone Cut', on: ['spot:bellstone'], hint: 'North-east hills, past the copper and tin.',
    text: 'An ordinary human quarry, until blasting cracked a Durnakai seal-stone that rings like a bell when struck. Something was closed here on purpose.' },
  place_delve: { cat: 'place', title: 'The Glimmer Delve', on: ['spot:delve_gears', 'kill:golem'], hint: 'The cursed cave north of the iron rocks.',
    text: 'The cave the villagers call cursed is a Durnakai mine from the Pact years. Its glimmerite went to Vaelthar forges, and a guardian of stone and fire was built to watch it. The guardian never stopped.' },
  place_deep: { cat: 'place', title: 'The Concordance Deep', on: ['spot:hollow_door', 'stage:pact_circle:2'], hint: 'The Hollowdeep cavern, far north-east.',
    text: 'Humans call it the Hollowdeep. Durnakai carvings call it the Concordance Deep, ground held by all three peoples. A door taller than any house stands sealed at its heart.' },
  place_mire: { cat: 'place', title: 'The Mire', on: ['spot:mire_shrine', 'spot:mire_spring', 'quest:mire'], hint: 'The south-east swamp.',
    text: 'Once a clear Sylvaren fen of reeds and fish-ponds. Water from the Deepfire turned it sour. Its creatures grew strange, its wood grew dark and stubborn, and the Sylvaren shrines sank into the bog.' },
  place_ashlands: { cat: 'place', title: 'The Ashlands', on: ['spot:ash_bones', 'spot:ash_bridge', 'quest:ashroad'], hint: 'Ashwood Vale and Embervale.',
    text: 'Ashwood Vale and Embervale burned in the Breaking and never healed. Under the ash: old roads, a fallen bridge and the bones of a battle nobody sings about.' },
  place_crown: { cat: 'place', title: 'The Ashspire Forge', on: ['spot:crown_tablet', 'kill:varkh'], hint: 'The Cinder Crown, south of Embervale.',
    text: 'The ring of stones called the Cinder Crown is the hearth of a Vaelthar forge-hold, the Ashspire. Its fire should have died centuries ago. Someone keeps feeding it.' },
  place_glade: { cat: 'place', title: 'The Listening Glade', on: ['spot:glade_stone', 'vigil:reliquary'], hint: 'Vigil Glade, south of Brackenford.',
    text: 'Before it was Vigil Glade it was a Sylvaren record-grove, where songs were kept in the living hedges. Three sisters found what was left of those records, and swore to keep them.' },
  place_grove: { cat: 'place', title: 'Elder Grove and Mistmere', on: ['spot:grove_stag', 'spot:mist_graves', 'quest:grove'], hint: 'The far east.',
    text: 'The Elder Grove is old Sylvaren heartwood. Mistmere beside it has been foggy since the Breaking; travellers say the mist remembers faces.' },
  place_ring: { cat: 'place', title: 'The Concord Ring', on: ['stage:pact_circle:5'], hint: 'Found late in The Broken Pact.',
    text: 'Three standing stones in a buried ring east of Brackenford, one for each people. Here the Pact was renewed every generation. It has been under the turf for a thousand years. It is not quiet any more.' },
  // ---------- people ----------
  person_archivist: { cat: 'person', title: 'Archivist Odell Penhallow', on: ['talk:archivist', 'stage:pact_echoes:1'], hint: 'Brackenford\'s historian.',
    text: 'A retired scribe who keeps a cottage full of rubbings and bad tea in Brackenford. He doesn\'t believe any of the stories about the Breaking, and says so loudly.' },
  person_founders: { cat: 'person', title: 'The founders of Brackenford', on: ['spot:brk_memorial'], hint: 'There is a memorial in the village.',
    text: 'Seven families who crossed the sea four hundred years ago. Their memorial thanks "the old stones that held us up" without asking who laid them.' },
  person_wardens: { cat: 'person', title: 'The Wardens', on: ['talk:halric', 'quest:oath'], hint: 'Ask the Warden-Captain at the inn.',
    text: 'An old human order sworn to keep folk out of dangerous places. Some Wardens now wonder if they were guarding the ruins from people, or people from the truth.' },
  person_maren: { cat: 'person', title: 'Maren the Thornblade', on: ['kill:maren', 'vigil:reliquary'], hint: 'Vigil Glade.',
    text: 'The eldest sister, a farmhand who held the glade gate with a blade and stubbornness. The hedges still rise at her word, as they did for the record-keepers before her.' },
  person_sable: { cat: 'person', title: 'Sable the Farshot', on: ['kill:sable', 'vigil:reliquary'], hint: 'Vigil Glade.',
    text: 'A hunter who kept treasure-seekers away from the glade. She never let anyone close enough to argue, and she still doesn\'t.' },
  person_isolde: { cat: 'person', title: 'Isolde the Hexweaver', on: ['kill:isolde', 'vigil:reliquary'], hint: 'Vigil Glade.',
    text: 'The youngest, and the cleverest. She learned the Sylvaren record-songs and wove them into charms so they would never be lost. The weave held. It held her sisters too, and that is why the vigil never ends.' },
  person_varkh: { cat: 'person', title: 'Varkh, the Cinder-Thane', on: ['kill:varkh', 'spot:crown_tablet'], hint: 'The Cinder Crown.',
    text: 'A human forge-lord who found the Ashspire two centuries ago. He says a voice in the coals taught him the old smithing, and he swore it his loyalty. The forge\'s fire keeps him alive, and he will not let it go out.' },
  // ---------- creatures ----------
  beast_mirewyrm: { cat: 'creature', title: 'The Mirewyrm', on: ['kill:mirewyrm'], hint: 'The heart of the swamp.',
    text: 'The Sylvaren once kept gentle fen-wyrms in these waters. The Deepfire\'s poison got into their blood. What is left is huge, angry and venomous, and still guards the old ponds.' },
  beast_colossus: { cat: 'creature', title: 'The Cinder Colossus', on: ['kill:golem', 'item:golem_core'], hint: 'The Glimmer Delve.',
    text: 'Durnakai stone, Vaelthar fire. A guardian built together in the Pact years to keep the Glimmer Delve, still keeping it with nobody to report to.' },
  beast_wardens: { cat: 'creature', title: 'Grove wardens', on: ['kill:grove_warden'], hint: 'The Elder Grove.',
    text: 'Living timber shaped by the Sylvaren to tend the grove. Left alone for a thousand years, some have forgotten what tending means.' },
  beast_wraiths: { cat: 'creature', title: 'Mist wraiths', on: ['kill:mist_wraith', 'item:mist_essence'], hint: 'Mistmere.',
    text: 'Nobody agrees what they are. Ilsa calls them "the Breaking, still breathing".' },
  beast_cinders: { cat: 'creature', title: 'Cinderlings and imps', on: ['kill:cinderling', 'kill:cinder_imp'], hint: 'Embervale and the Cinder Crown.',
    text: 'Sparks from old forges that never settled. Near the Ashspire they gather into imps when the fire is stirred.' },
  beast_hexmotes: { cat: 'creature', title: 'Hexmotes', on: ['kill:hexmote'], hint: 'Isolde\'s weave.',
    text: 'Scraps of record-song caught in Isolde\'s charms. They feed her because they are part of what she promised to keep.' },
  // ---------- documents ----------
  doc_tally: { cat: 'document', civ: 'durnakai', title: 'The Tharrowmeet tally-stone', on: ['spot:brk_stones'], hint: 'Brackenford\'s oldest stones.',
    text: '"Forty measures of glimmer, north road. Twelve bales of reed-silk, fen road. Two hundred ingots, peak road." A trade tally carved in three scripts, one for each people.' },
  doc_memorial: { cat: 'document', title: 'The founders\' memorial', on: ['spot:brk_memorial'], hint: 'Brackenford.',
    text: '"Here we stopped, for the old stones held us up. May they hold our children." Four hundred years old. The stones it thanks are three thousand.' },
  doc_bellstone: { cat: 'document', civ: 'durnakai', title: 'The Bellstone seal', on: ['stage:pact_beneath:4'], hint: 'Chapter II of The Broken Pact.',
    text: 'Behind the seal: a work-ledger in Durnakai script. "Passage closed by order of the Deep-Council after the fire. No hand opens it while the Pact stays broken." The order is twelve hundred years old.' },
  doc_shrine: { cat: 'document', civ: 'sylvaren', title: 'The fen-shrine song', on: ['spot:mire_shrine'], hint: 'The Mire.',
    text: 'Antler-marks cut in a sunken arch, which the Archivist reads as a song: "Fire from above, stone from below. They tore the earth we kept and did not ask us."' },
  doc_vaelthar: { cat: 'document', civ: 'vaelthar', title: 'The Ashspire tablet', on: ['spot:crown_tablet'], hint: 'The Cinder Crown.',
    text: 'Bronze, flame-etched: "The stone-folk dug where they were told not to dig, and woke the Deepfire. We flew to bind it and they sealed their doors on us." It does not match what the Durnakai wrote.' },
  doc_door: { cat: 'document', civ: 'durnakai', title: 'The Deep door', on: ['spot:hollow_door'], hint: 'The Hollowdeep.',
    text: 'Carved deep into the great door: "The fire-folk wanted the Veinlight for their forges. Their fire found it first. We sealed the Deep and paid in our own." It does not match what the Vaelthar wrote.' },
  doc_sisters: { cat: 'document', title: 'The sisters\' last entry', on: ['spot:glade_stone'], hint: 'Vigil Glade\'s reliquary.',
    text: 'Scratched on the reliquary in a human hand: "We found the singing hedges dying. Isolde has caught their songs. We will keep them until someone comes who can read them. Until then, nobody passes."' },
  doc_ledger: { cat: 'document', title: 'The burnt dig-ledger', on: ['stage:pact_circle:5'], hint: 'Late in The Broken Pact.',
    text: 'A scorched sheet found under the Concord Ring. It lists tools, shifts and a seal of approval. The seal marks are burnt through, but there is more than one of them.' },
  // ---------- artefacts ----------
  art_eldercrystal: { cat: 'artefact', title: 'Eldercrystal', on: ['item:eldercrystal'], hint: 'Mined deep in the Hollowdeep.',
    text: 'The Durnakai called raw Veinlight "the living vein". Eldercrystal is what is left when it cools and dies: still beautiful, still faintly warm, and still under the Deep where the Breaking began.' },
  art_core: { cat: 'artefact', title: 'Cinder cores', on: ['item:golem_core', 'item:colossus_eye'], hint: 'From the Cinder Colossus.',
    text: 'Vaelthar fire-hearts set in Durnakai stone. They burn without fuel and nobody living knows how to make another.' },
  art_relic: { cat: 'artefact', title: 'The ancient mire relic', on: ['item:mire_relic'], hint: 'A rare find from the Mirewyrm.',
    text: 'A Sylvaren keepsake of polished antler and green stone, carved with the fen as it was: clear water, fish, reeds. It is the only picture of the old Mire anyone has.' },
  art_locket: { cat: 'artefact', title: 'The Locket of Three', on: ['item:vigil_locket'], hint: 'From the Vigil reliquary.',
    text: 'Three tiny portraits, painted by a village artist three hundred years ago. Whoever wears it carries the sisters\' memory out of the glade, which may be the only way they ever leave.' },
  art_cinderforged: { cat: 'artefact', title: 'Cinderforged armour', on: ['item:cinder_helm', 'item:cinder_plate', 'item:cinder_legs', 'item:cinder_gauntlets'], hint: 'Varkh\'s forge.',
    text: 'Plate quenched in the Ashspire\'s fire the Vaelthar way. Wear the whole set and the forge\'s temper wakes in it.' },
  art_ancient: { cat: 'artefact', title: 'Ancient ore', on: ['item:ancient_ore'], hint: 'The very bottom of the Hollowdeep.',
    text: 'Durnakai miners called it "first-stone", from the roots of the world. Working it takes Vaelthar heat and Durnakai patience at once, which is why so few ever have.' },
  // ---------- crafts and traditions (from training) ----------
  craft_attack: { cat: 'craft', title: 'Guardian drills', on: ['level:attack:20'], hint: 'Attack 20.', text: 'The cuts and thrusts Brackenford teaches were copied, long ago, from carvings of Durnakai gate-guards and Vaelthar duellists.' },
  craft_strength: { cat: 'craft', title: 'Stonebearing', on: ['level:strength:20'], hint: 'Strength 20.', text: 'Old drovers lifted "Durnakai stones", shaped weights found in ruins. Nobody knows what they were really for.' },
  craft_defence: { cat: 'craft', title: 'Layered plate', on: ['level:defence:25'], hint: 'Defence 25.', text: 'Overlapping plates that spread a blow came from Durnakai builders, who thought about armour the way they thought about walls.' },
  craft_vitality: { cat: 'craft', title: 'Wild-craft', on: ['level:vitality:20'], hint: 'Vitality 20.', text: 'Which water is safe, which moss stops bleeding, when to rest. Most of it was learnt from watching what Sylvaren-touched beasts do.' },
  craft_wood1: { cat: 'craft', civ: 'sylvaren', title: 'The regrowth cut', on: ['level:woodcutting:15'], hint: 'Woodcutting 15.', text: 'Cut low and clean and the tree comes back. Foresters say it is common sense. The Sylvaren made it law.' },
  craft_wood2: { cat: 'craft', civ: 'sylvaren', title: 'Heartwood patience', on: ['level:woodcutting:40'], hint: 'Woodcutting 40.', text: 'Old trees in the Elder Grove were planted by the Sylvaren to be cut a thousand years later. You are, it turns out, right on time.' },
  craft_fish1: { cat: 'craft', civ: 'sylvaren', title: 'Never the first fish', on: ['level:fishing:15'], hint: 'Fishing 15.', text: 'Throw back the first catch of the day. Every fisher on the lake does it, and none of them can say why. It is a Sylvaren custom.' },
  craft_fish2: { cat: 'craft', civ: 'sylvaren', title: 'Water-reading', on: ['level:fishing:40'], hint: 'Fishing 40.', text: 'Where clean water meets bad, fish crowd and change. The ancient lakefish are as old as the lake, and some say older.' },
  craft_mine1: { cat: 'craft', civ: 'durnakai', title: 'Pick-marks', on: ['level:mining:15'], hint: 'Mining 15.', text: 'Some old rock faces carry neat, square pick-marks far too even for a human arm. You start to recognise them.' },
  craft_mine2: { cat: 'craft', civ: 'durnakai', title: 'Reading the seam', on: ['level:mining:40'], hint: 'Mining 40.', text: 'The Durnakai followed seams by the sound they made. Strike, listen, follow the ring. It works.' },
  craft_smith1: { cat: 'craft', civ: 'vaelthar', title: 'The Vaelthar quench', on: ['level:smithing:15'], hint: 'Smithing 15.', text: 'Quench hot, quench fast, quench once. Brannoc swears by it and calls it "the old way". It is older than he thinks.' },
  craft_smith2: { cat: 'craft', title: 'Stone and fire alloys', on: ['level:smithing:40'], hint: 'Smithing 40.', text: 'The best alloys need Vaelthar heat and Durnakai recipes together. Even in metal, the Pact was a partnership.' },
  craft_cook: { cat: 'craft', title: 'Hearth-craft', on: ['level:cooking:25'], hint: 'Cooking 25.', text: 'This one is purely human: what newcomers learnt about feeding themselves in a strange land. The old peoples never cared much for cooking.' },
  // ---------- mysteries (never answered in this chapter) ----------
  myst_who: { cat: 'mystery', title: 'Who broke the Pact?', on: ['quest:pact_echoes'], hint: 'The Broken Pact, chapter I.',
    text: 'Every account blames someone else. The Archivist keeps a list of who blames whom, and it is getting longer.' },
  myst_accounts: { cat: 'mystery', title: 'Two stories that cannot both be true', on: ['stage:pact_embers:5'], hint: 'The Broken Pact, chapter IV.',
    text: 'The Vaelthar tablet says the Durnakai dug first. The Durnakai door says Vaelthar fire found the Veinlight. The Sylvaren say both tore the land. At least one of them is lying. Possibly all three.' },
  myst_hands: { cat: 'mystery', title: 'Whose hands were in the Deep?', on: ['quest:pact_circle'], hint: 'The Broken Pact, chapter V.',
    text: 'The burnt ledger approved the dig with more than one seal. Whose? The page that would say is ash.' },
  myst_coals: { cat: 'mystery', title: 'The voice in the coals', on: ['kill:varkh'], hint: 'Varkh, the Cinder-Thane.',
    text: 'Varkh swears a voice taught him the Vaelthar arts. Madness, a trick of the fire, or someone still listening from the peaks?' },
  myst_vigil: { cat: 'mystery', title: 'Why does the vigil never end?', on: ['vigil:reliquary'], hint: 'Vigil Glade.',
    text: 'Isolde\'s weave keeps the songs safe and keeps the sisters with them. Could anyone read the songs and let them rest?' },
  myst_return: { cat: 'mystery', title: 'The Return', on: ['quest:pact_circle'], hint: 'The end of The Broken Pact.',
    text: 'Fresh scorch on a Concord stone. A Durnakai seal cut again from the inside. A stag\'s print in the fen mud, a stag the size of a horse. They are coming back.' },
};

// ---------- ruins you can read ----------
// Each has a style (civ) and a kind that decides its drawing. Positions are wishes: genLore moves a spot to the
// nearest free tile so it never covers a tree, rock, person or path. solid spots block their tile.
const LORE_SPOTS = [
  { id: 'isle_pactstone', kind: 'pactstone', civ: 'all', name: 'Weathered pact stone', x: 113, y: 36, solid: true, text: 'Three worn marks on one stone: a flame in a broken ring, a split mountain with a gem, two antlers around a leaf. Someone has polished them by touching, for a very long time.' },
  { id: 'isle_carving', kind: 'inscription', civ: 'durnakai', name: 'Old foundation carving', x: 110, y: 17, text: 'The bank hall stands on squared blocks much older than the hall. One carries a carved mountain split in two.' },
  { id: 'brk_stones', kind: 'foundation', civ: 'durnakai', name: 'Old foundation stones', x: 27, y: 23, text: 'Huge squared stones, half buried under the square. Lines of tallies are cut into one in three different scripts.' },
  { id: 'brk_memorial', kind: 'memorial', civ: 'human', name: 'Founders\' memorial', x: 35, y: 27, solid: true, text: 'A carved post with seven family names. "Here we stopped, for the old stones held us up. May they hold our children."' },
  { id: 'brk_threemark', kind: 'pactstone', civ: 'all', name: 'Three-marked stone', x: 17, y: 25, solid: true, text: 'A boundary stone at the west road. The same three marks as everywhere else, worn smooth, as if the road was once three roads.' },
  { id: 'bellstone', kind: 'sealed_door', civ: 'durnakai', name: 'Bellstone seal', x: 70, y: 12, solid: true, text: 'A round slab of dark stone set into the quarry face, cracked by blasting. It rings when you knock.' },
  { id: 'delve_gears', kind: 'machinery', civ: 'durnakai', name: 'Stone gearwork', x: 61, y: 7, solid: true, text: 'Interlocking stone wheels taller than you, still turning very slowly. Somewhere below, something is still being pumped.' },
  { id: 'hollow_door', kind: 'great_door', civ: 'durnakai', name: 'The Deep door', x: 92, y: 19, solid: true, text: 'A door of black stone three times your height, carved with a mountain split around a single diamond. It has not opened in a very long time.' },
  { id: 'mire_shrine', kind: 'shrine', civ: 'sylvaren', name: 'Sunken antler arch', x: 50, y: 36, solid: true, text: 'Two curved stones meeting like antlers over a sunken path, carved with marks like music.' },
  { id: 'mire_spring', kind: 'spring', civ: 'sylvaren', name: 'Soured spring', x: 59, y: 33, text: 'A stone-lined spring channel, Sylvaren work. The water in it is brown and smells of iron and smoke.' },
  { id: 'ash_bones', kind: 'battlefield', civ: 'all', name: 'Battlefield remains', x: 70, y: 28, text: 'Under the ash: a scorched shield bigger than a door, a stone spear-head, a curved antler-blade. Three peoples fell here together.' },
  { id: 'ash_bridge', kind: 'bridge_ruin', civ: 'durnakai', name: 'Fallen bridge', x: 79, y: 36, solid: true, text: 'The stub of a stone bridge with nothing left to cross. The river it spanned is now ash and a trickle.' },
  { id: 'ash_banner', kind: 'banner', civ: 'vaelthar', name: 'Ancient banner', x: 66, y: 41, solid: true, text: 'A bronze standard with a scrap of crimson cloth that never quite burned: three flames in a broken circle.' },
  { id: 'crown_tablet', kind: 'tablet', civ: 'vaelthar', name: 'Ashspire tablet', x: 77, y: 42, solid: true, text: 'A bronze tablet in the Crown\'s ring, etched with flames and angular script.' },
  { id: 'glade_stone', kind: 'inscription', civ: 'sylvaren', name: 'Reliquary inscription', x: 30, y: 43, text: 'Words scratched on the reliquary\'s stone base, in a human hand, under much older antler-marks.' },
  { id: 'grove_stag', kind: 'statue', civ: 'sylvaren', name: 'Broken stag statue', x: 86, y: 27, solid: true, text: 'A stone stag, antlers snapped, kneeling as if to drink. Moss has grown in the shape of a leaf on its brow.' },
  { id: 'mist_graves', kind: 'graves', civ: 'all', name: 'Forgotten graves', x: 86, y: 36, text: 'Low mounds in a ring, each marked with a different kind of stone. Nobody tends them. The mist does.' },
  // The Concord Ring: three stones and a heart-stone, readable once The Broken Pact gets there.
  { id: 'ring_heart', kind: 'ringstone', civ: 'all', name: 'Buried stone', x: 54, y: 27, solid: true, text: 'A flat stone poking out of the grass, too square to be natural.' },
  { id: 'ring_v', kind: 'standing', civ: 'vaelthar', name: 'Toppled standing stone', x: 52, y: 29, solid: true, ring: true, text: 'A fallen standing stone, its face hidden in the turf.' },
  { id: 'ring_d', kind: 'standing', civ: 'durnakai', name: 'Toppled standing stone', x: 56, y: 29, solid: true, ring: true, text: 'A fallen standing stone, its face hidden in the turf.' },
  { id: 'ring_s', kind: 'standing', civ: 'sylvaren', name: 'Toppled standing stone', x: 54, y: 25, solid: true, ring: true, text: 'A fallen standing stone, its face hidden in the turf.' },
];
let loreSpots = [];
// What NPCs think about the old days: one short talk each. Opinions differ on purpose.
const NPC_LORE = {
  archivist: { lore: 'era_origins', text: 'Everyone thinks history starts when the founders landed. Nonsense. Every wall in this village sits on older stone. The founders didn\'t build Brackenford, they <i>moved into it</i>.' },
  brannoc: { lore: 'craft_smith1', text: 'The old smiths? Better than me, and I\'m good. You find an old Vaelthar blade in a ruin, it\'s still sharp after a thousand years. Fire and patience, that\'s all metal is. They had more of both.' },
  doran: { lore: 'place_deep', text: 'I\'ve heard the knocking down there. Stone on stone, regular as a heartbeat. The stone-folk sealed those halls for a reason, and every young fool with a pick thinks he knows better.' },
  wren: { lore: 'craft_fish1', text: 'My mother threw back the first fish every morning and so do I. Bad luck not to. The tall ones in the old stories did the same, she said, the ones with antlers. Silly story. I still do it.' },
  isle_liss: { lore: 'craft_fish1', text: 'First fish of the day goes back. Always. Ask me why and I\'ll tell you it\'s polite. To whom, I couldn\'t say.' },
  pell: { lore: null, text: 'Old stones, old swords, old anything: if it\'s shiny, collectors in the city pay double. History is lovely. Profit is lovelier.' },
  tamsin: { lore: null, text: 'Some folk in the village go digging in the old stones. I\'d leave them be. Whatever lived here before us left for a reason, and I\'d rather it didn\'t come back to explain it.' },
  isle_varga: { lore: 'place_firstlight', text: 'Old marks on the stones? Don\'t go reading anything into them, recruit. Whoever carved them is long gone, and good riddance. Eyes on what\'s in front of you.' },
  maeve: { lore: 'place_brackenford', text: 'My grandmother said the square was laid on stones that were already here, old as the hills. Brackenford\'s older than any of us realise, I think. Ask the Archivist; he\'ll talk till sunset.' },
  ysolde: { lore: 'place_ashlands', text: 'You read ash like a battlefield if you\'ve seen one. Lines where shields stood. Heaps where folk fell. Whatever burned here, it was a war first and a fire second.' },
  ilsa: { lore: 'civ_sylvaren', text: 'I have seen one. Once. Taller than a horse, antlers like an old oak, standing in the grove at dawn. It looked at me the way you\'d look at a stranger in your kitchen. Then it was gone.' },
  halric: { lore: 'person_wardens', text: 'The Wardens were founded to keep folk away from old, dangerous places. Some nights I wonder whether we were protecting people from the ruins, or the ruins from people.' },
  keeper: { lore: 'place_glade', text: 'The village tells it plain: three sisters swore to guard the glade and never stopped. What they guarded, the village doesn\'t say. Old songs, Isolde\'s diary says. Songs in a hedge. Make of that what you will.' },
  isle_elsabet: { lore: null, text: 'Firstlight has welcomed newcomers since before Brackenford had a roof. Funny, that. As if the island was made for meeting.' },
  isle_dunmore: { lore: 'craft_smith1', text: 'Every smith learns the quick quench. Every smith thinks their master invented it. None of them did.' },
};
// Future-facing data only (brief sections 14 and 15). Nothing reads these yet, and nothing is permanent.
const FACTIONS = { vaelthar: { name: 'Vaelthar', rep: 0 }, durnakai: { name: 'Durnakai', rep: 0 }, sylvaren: { name: 'Sylvaren', rep: 0 } };
const WORLD_EVENTS = {
  ember_awakening: { name: 'The Ember Awakening', active: false, civ: 'vaelthar' },
  stone_stirring: { name: 'The Stone Stirring', active: false, civ: 'durnakai' },
  wild_reclamation: { name: 'The Wild Reclamation', active: false, civ: 'sylvaren' },
  forgotten_expedition: { name: 'The Forgotten Expedition', active: false, civ: null },
};

// ---------- discovery ----------
const LORE_INDEX = {}; // trigger -> [ids]
Object.entries(LORE).forEach(([id, L]) => (L.on || []).forEach((t) => (LORE_INDEX[t] = LORE_INDEX[t] || []).push(id)));
const loreKnown = (id) => !!(player && player.lore && player.lore[id]);
const loreCount = () => Object.keys(LORE).filter(loreKnown).length;
function discoverLore(id, quiet) {
  if (!LORE[id] || loreKnown(id)) return false;
  if (!player.lore) player.lore = {};
  player.lore[id] = Date.now(); dirty.quests = true;
  if (!quiet) { chat(`New Chronicle entry: ${LORE[id].title}`, '#c8b0ff'); if (ui.lore) ui.lore(id); }
  return true;
}
// Something happened in the world: unlock every entry it opens. Returns how many were new.
function loreEvent(kind, target, val) {
  if (!player) return 0;
  let n = 0;
  if (kind === 'level') { Object.keys(LORE_INDEX).forEach((t) => { const [k, s, l] = t.split(':'); if (k === 'level' && s === target && val >= +l) LORE_INDEX[t].forEach((id) => { if (discoverLore(id)) n++; }); }); return n; }
  (LORE_INDEX[target === undefined ? kind : `${kind}:${target}`] || []).forEach((id) => { if (discoverLore(id)) n++; });
  return n;
}
// Unlock quietly everything a returning player has already earned (levels, quests, kills, collection log).
// Runs on load, so old saves gain their history without a flood of pop-ups.
function loreSweep() {
  if (!player) return;
  const met = (t) => {
    const [k, a, b] = t.split(':');
    if (k === 'start') return true;
    if (k === 'level') return lvl(a) >= +b;
    if (k === 'quest') return QUESTS[a] && questDone(a);
    if (k === 'stage') return QUESTS[a] && (player.quests[a] || 0) >= +b;
    if (k === 'kill') return (player.kc && player.kc[a] > 0) || (player.deeds && player.deeds.tally && player.deeds.tally['kill:' + a] > 0);
    if (k === 'item') return !!(player.collection && player.collection[a]) || (typeof ownsItem === 'function' && ownsItem(a));
    if (k === 'vigil') return (player.vigils || 0) > 0;
    return false;
  };
  Object.entries(LORE).forEach(([id, L]) => { if (!loreKnown(id) && (L.on || []).some(met)) discoverLore(id, true); });
}
function validLore(raw) {
  const out = {}; if (!raw || typeof raw !== 'object') return out;
  Object.entries(raw).forEach(([id, t]) => { if (LORE[id] && Number.isFinite(t)) out[id] = t; });
  return out;
}

// ---------- the world ----------
function genLore() {
  loreSpots = [];
  const busy = (x, y) => !walkable(x, y) || nodes.some((n) => n.x === x && n.y === y) || objects.some((o) => o.x === x && o.y === y) || npcs.some((n) => n.x === x && n.y === y)
    || loreSpots.some((s) => s.x === x && s.y === y) || [T.PATH, T.BRIDGE, T.COBBLE].includes(tileAt(x, y)) || (typeof buildings !== 'undefined' && buildings.some((b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1));
  LORE_SPOTS.forEach((S) => {
    let at = null;
    for (let d = 0; d < 7 && !at; d++) for (let dy = -d; dy <= d && !at; dy++) for (let dx = -d; dx <= d && !at; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue;
      const x = S.x + dx, y = S.y + dy;
      if (!busy(x, y) && (d === 0 || !S.ring)) at = [x, y];
    }
    if (!at) return;
    const s = { kind: 'lore', id: S.id, type: S.kind, civ: S.civ, name: S.name, x: at[0], y: at[1], solid: !!S.solid };
    loreSpots.push(s);
    for (let i = props.length - 1; i >= 0; i--) if (props[i].x === s.x && props[i].y === s.y) props.splice(i, 1);
    if (s.solid) blockers[s.y * MAP_W + s.x] = 1;
  });
}
const loreSpotAt = (x, y) => loreSpots.find((s) => s.x === x && s.y === y);
const LORE_SPOT = Object.fromEntries(LORE_SPOTS.map((S) => [S.id, S]));
// Reading a ruin: a short dialogue. The Broken Pact can add a step on top (pact.js).
function loreSpotDialog(s) {
  const S = LORE_SPOT[s.id]; if (!S) return null;
  const pact = typeof pactSpot === 'function' ? pactSpot(s.id) : null;
  const ids = LORE_INDEX['spot:' + s.id] || [];
  const fresh = ids.filter((id) => !loreKnown(id));
  fresh.forEach((id) => discoverLore(id));
  const tail = fresh.length ? `<br><br><i>New in your Chronicle: ${fresh.map((id) => LORE[id].title).join(', ')}.</i>` : '';
  return node(S.name, (pact && pact.text ? pact.text : S.text) + tail, pact && pact.opts);
}
// The "old days" talk an NPC adds to their usual conversation.
function npcLoreTalk(id) {
  const L = NPC_LORE[id]; if (!L) return null;
  loreEvent('talk', id); if (L.lore) discoverLore(L.lore);
  return node(npcName(id), L.text);
}
function npcName(id) { const n = npcs.find((q) => q.id === id); return n ? n.name : id; }
