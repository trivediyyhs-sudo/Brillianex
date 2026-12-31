export type AspectRatio = '16:9' | '1:1' | '9:16';
export type AdCategory = 'ecosystem' | 'flagship' | 'holiday';

export interface SocialAdTemplate {
  id: string;
  category: AdCategory;
  brand: string;
  title: string;
  badge?: string;
  suggestedDate?: string; // YYYY-MM-DD for 2027 holidays
  dateLabel?: string;
  note?: string;
  prompts: Record<AspectRatio, string>;
  caption: string;
  hashtags: string;
  defaultPlatforms: string[];
}

export const SOCIAL_PLATFORMS = ['Instagram', 'LinkedIn', 'X', 'WhatsApp'] as const;

export const SOCIAL_AD_LIBRARY: SocialAdTemplate[] = [
  // ---------- ECOSYSTEM BRANDS (10) ----------
  {
    id: 'eco-nitivaani-1',
    category: 'ecosystem',
    brand: 'NitiVaani AI',
    title: 'Voice-First Citizen Complaints',
    badge: 'Citizen Layer',
    prompts: {
      '16:9':
        'Clean dark-navy (#0A101D) and cyan SaaS editorial banner. Left side displays a glowing Hindi voice-wave transcription card reading "“सड़क पर बड़ा गड्ढा है...” → Road Damage · Routed"; right side features crisp bold headline "Every Citizen Voice, Routed to Action.", eyebrow "NITIVAANI AI · CITIZEN LAYER", badges "Multilingual · Voice-First · AI Routing".',
      '1:1':
        'Minimalist square graphic centered on a glowing microphone waveform transforming into a structured digital ticket pill. Top text: "NITIVAANI AI"; headline "Speak in Your Language. Skip the Forms."; bottom tags "Hindi & Regional · Instant Department Routing · Brillianex".',
      '9:16':
        'Vertical mobile-first dark UI poster: glowing voice soundwave at bottom rising into a clean structured civic ticket card mid-frame ("Category: Road Damage · Status: Routed"). Top bold headline "No Forms. Just Speak.", subline "NitiVaani AI turns everyday speech into action.", footer "Brillianex Solutions".',
    },
    caption:
      'Citizens shouldn’t have to navigate confusing portals or rigid forms just to report a broken road. NitiVaani AI turns spoken or written complaints—in the citizen’s own language—into structured grievances routed to the right department the first time.',
    hashtags: '#NitiVaaniAI #CivicTechIndia #VoiceAI #MultilingualAI #CitizenFirst #GovTech #BrillianexSolutions',
    defaultPlatforms: ['Instagram', 'LinkedIn', 'X'],
  },
  {
    id: 'eco-nitivaani-2',
    category: 'ecosystem',
    brand: 'NitiVaani AI',
    title: 'Accessibility & First-Time Routing',
    badge: 'Inclusion',
    prompts: {
      '16:9':
        'Warm documentary-meets-tech split frame: left shows an Indian shopkeeper speaking naturally into a smartphone on a sunlit street; right shows a crisp dark glass card illustrating "Voice → Understood → Right Department" with headline "Smart Cities Should Understand Everyone." and tag "NitiVaani AI · Brillianex Solutions".',
      '1:1':
        'Balanced clean slate graphic highlighting multilingual speech bubbles merging into one sleek emerald checkmark labeled "Routed Right. First Time." Headline: "Citizen Voices Without Barriers.", eyebrow "NITIVAANI AI", subtle footer "Brillianex Solutions".',
      '9:16':
        'Vertical dusk street photo framing an elderly citizen comfortably sending a voice note, soft upper dark gradient holding crisp text "Built for Real India. Spoken in Your Language.", lower clean badge "NITIVAANI AI · Zero Forms Required".',
    },
    caption:
      'Digital governance only works when everyone can use it—regardless of typing comfort or language. NitiVaani AI meets citizens where they are so complaints reach action faster.',
    hashtags: '#DigitalInclusion #NitiVaaniAI #AccessibleTech #SmartGovernance #MadeInIndia #BrillianexSolutions',
    defaultPlatforms: ['Instagram', 'LinkedIn', 'WhatsApp'],
  },
  {
    id: 'eco-praharix-1',
    category: 'ecosystem',
    brand: 'PrahariX',
    title: 'City-Wide Incident & Infrastructure Vision',
    badge: 'Civic Vision',
    prompts: {
      '16:9':
        'Dramatic aerial dusk visual of an Indian arterial corridor with clean translucent cyan detection overlays highlighting road potholes, waste bins, and traffic flow. Left dark panel text: "PRAHARIX", headline "See Civic Issues Before They Escalate.", bullets "Road & Potholes · Sanitation · Fire & Safety Alerts".',
      '1:1':
        'High-contrast square mosaic of 4 sleek camera-vision frames (pothole scan, sanitation check, traffic flow, safety alert) framed cleanly in #0A101D with central bold badge "PRAHARIX · Civic Vision Intelligence" and bottom line "Detect · Verify · Notify".',
      '9:16':
        'Vertical wet-asphalt night avenue shot with glowing cyan scan mesh from a smart roadside camera highlighting surface damage. Upper third text: "PRAHARIX", headline "Proactive Cities Start With Better Vision.", lower badges "Roads · Waste · Safety · Traffic".',
    },
    caption:
      'Cities don’t need more CCTV footage sitting unwatched. PrahariX turns camera feeds into structured infrastructure, sanitation, fire, and traffic alerts—ready for rapid municipal response.',
    hashtags: '#PrahariX #SmartInfrastructure #ComputerVision #CivicSafety #UrbanTechIndia #BrillianexSolutions',
    defaultPlatforms: ['Instagram', 'LinkedIn', 'X'],
  },
  {
    id: 'eco-praharix-2',
    category: 'ecosystem',
    brand: 'PrahariX',
    title: '1090 Chauraha ATMS & Human-Reviewed e-Challan',
    badge: 'ATMS · Lucknow',
    prompts: {
      '16:9':
        'Panoramic golden-dusk aerial view inspired by 1090 Chauraha, Lucknow alongside a calm teal river and sandstone plaza, showing smooth flowing traffic under smart gantries. Left text overlay: "PRAHARIX · ATMS & ENFORCEMENT", headline "Autonomous Flow. Human-Reviewed Penalties.", pills "Night & Holiday Mode · Zero Auto-Challans".',
      '1:1':
        'Crisp split square: top half shows concentric sandstone roundabout flowing smoothly under emerald signal lines ("Adaptive Roundabout ATMS"); bottom half shows an officer review badge ("Human Verification Required Before e-Challan"). Brand footer: "PrahariX · Brillianex Solutions".',
      '9:16':
        'Vertical twilight aerial view of an illuminated Indian roundabout with flowing green-and-yellow autos, cars, and e-buses. Upper text: "1090 Chauraha · Smart Traffic Vision", "No Police at Night? ATMS Keeps Traffic Moving." Lower strip: "Right-of-Way Penalties · Strictly Human-Reviewed".',
    },
    caption:
      'Smooth traffic management and fair enforcement belong together. PrahariX ATMS adapts roundabout signals during nights and holidays—while every right-of-way obstruction penalty waits strictly for human officer review.',
    hashtags: '#PrahariX #ATMS #1090Chauraha #LucknowTraffic #ResponsibleAI #HumanInTheLoop #RoadSafetyIndia',
    defaultPlatforms: ['Instagram', 'LinkedIn', 'X', 'WhatsApp'],
  },
  {
    id: 'eco-loksetu-1',
    category: 'ecosystem',
    brand: 'LokSetu',
    title: 'One Command Centre for the Whole Municipality',
    badge: 'Operator Console',
    prompts: {
      '16:9':
        'Sleek executive dark-mode console illustration (#0A101D) showing four connected luminous modules—Grievances, Incidents, Recycling, and Field Ops—displayed cleanly across a wide monitor floating over a dark urban map. Left bold headline: "One Command Centre for the Whole Municipality.", eyebrow "LOKSETU OPERATOR CONSOLE".',
      '1:1':
        'Minimalist radial hub diagram centered on glowing badge "LOKSETU" connected by crisp cyan and emerald lines to 4 surrounding tiles: "NitiVaani Grievances", "PrahariX Incidents", "Recycling Plant", "Field Ops". Top headline: "Every Department. One Screen."',
      '9:16':
        'Vertical dark-glass UI stack flowing smoothly top-to-bottom: Citizen Complaint → AI Incident → Live Work Order → Verified Closure, anchored by crisp header "LOKSETU CONSOLE" and "Unified Municipal Operations", footer "Brillianex Solutions".',
    },
    caption:
      'Municipalities lose precious hours jumping between disconnected portals. LokSetu brings citizen grievances, incident detection, recycling operations, and field dispatch together inside one unified operator console.',
    hashtags: '#LokSetu #MunicipalTech #CommandCenter #SmartGovernance #GovTechIndia #BrillianexSolutions',
    defaultPlatforms: ['LinkedIn', 'Instagram', 'X'],
  },
  {
    id: 'eco-loksetu-2',
    category: 'ecosystem',
    brand: 'LokSetu',
    title: 'Closing Departmental Silos',
    badge: 'Operations',
    prompts: {
      '16:9':
        'Clean side-by-side comparison on deep slate: left shows tangled gray disconnected lines labeled "Fragmented Silos"; right shows sleek luminous cyan-and-emerald pathways flowing cleanly through "LOKSETU" labeled "Single Source of Operational Truth". Bottom tag: "Brillianex Ecosystem".',
      '1:1':
        'Modern minimalist dark-mode dashboard snapshot graphic framed neatly on slate with bold text overlay: "Stop Chasing Spreadsheets. Start Dispatching Solutions.", eyebrow "LOKSETU · ILLUSTRATIVE WORKFLOW".',
      '9:16':
        'Vertical editorial infographic with clean dark backdrop: "4 Modules. 1 Console." followed by sharp icon cards (Grievances · Incidents · Recycling · Field Ops), subtle note "Illustrative Operator Layout · Brillianex Solutions".',
    },
    caption:
      'Visibility without action is just noise. LokSetu connects every link of the civic chain so municipal teams see what’s happening—and who’s resolving it—at a glance.',
    hashtags: '#LokSetu #DigitalGovernance #CivicOperations #SmartCitiesIndia #BrillianexSolutions',
    defaultPlatforms: ['LinkedIn', 'X'],
  },
  {
    id: 'eco-fieldops-1',
    category: 'ecosystem',
    brand: 'Field Operations Management',
    title: 'Workforce on Demand',
    badge: 'Planned Service',
    prompts: {
      '16:9':
        'Crisp daylight editorial visual of organized civic technicians in high-visibility jackets arriving cleanly at a city road site guided by a tablet showing a digital work order. Right dark slate overlay: "FIELD OPERATIONS MANAGEMENT", headline "A Workforce on Demand—Not Permanent Headcount.", small pill "Planned Service · Coming Soon".',
      '1:1':
        'Minimalist square graphic showing a glowing digital work order card snapping cleanly onto a map pin beside a neat crew dispatch icon. Headline: "From Alert to Boots on the Ground.", eyebrow "FIELD OPS · PLANNED VENTURE", footer "Brillianex Solutions".',
      '9:16':
        'Vertical sunrise shot of a neatly equipped civic maintenance crew starting their shift with mobile work orders. Upper text: "Workforce on Demand.", subline "Actioning AI-detected & citizen-reported tasks.", subtle bottom pill "Coming Soon · Brillianex Solutions".',
    },
    caption:
      'India’s municipalities aren’t short of detection tools—they’re short of agile execution capacity. Our planned Field Operations Management service pairs on-demand field crews directly with live civic work orders.',
    hashtags: '#FieldOperations #CivicExecution #UrbanMaintenance #SmartCities #BrillianexSolutions #ComingSoon',
    defaultPlatforms: ['LinkedIn', 'Instagram'],
  },
  {
    id: 'eco-fieldops-2',
    category: 'ecosystem',
    brand: 'Field Operations Management',
    title: 'Closing the Detection-to-Action Gap',
    badge: 'Planned Service',
    prompts: {
      '16:9':
        'Clean dark-tech two-stage graphic: left shows a glowing pothole alert pin labeled "Detected"; right shows a crisp emerald resolved checkmark beside a repaired asphalt road labeled "Resolved on the Ground". Headline: "Closing the Last Mile of Civic Tech.", tag "Field Operations · Planned Service".',
      '1:1':
        'Bold minimalist typography card over blurred city street lighting: "Alerts Don’t Fix Potholes. Teams Do.", clean subline "Live Work Orders · Field Verification · Coming Soon", footer "Brillianex Solutions".',
      '9:16':
        'Vertical isometric illustration tracing a glowing line from a PrahariX camera → LokSetu ticket → Field Crew repair pin. Header "The Last Mile Matters.", pill "Field Operations Management · Planned".',
    },
    caption:
      'Great AI only matters when it results in a fixed road, a cleared bin, or a safer junction. Field Operations Management is designed to close the gap between detection and real-world resolution.',
    hashtags: '#LastMileGovernance #CivicAction #FieldOps #PrahariX #LokSetu #BrillianexSolutions',
    defaultPlatforms: ['Instagram', 'LinkedIn', 'X'],
  },
  {
    id: 'eco-irp-1',
    category: 'ecosystem',
    brand: 'Integrated Recycling Plant',
    title: 'Complete Waste Recovery Campus',
    badge: 'Design Stage',
    prompts: {
      '16:9':
        'Bright architectural isometric 3D diorama of a clean modern Integrated Recycling Plant campus surrounded by green buffer trees in India, showing electric trucks entering sorting bays, covered conveyor lines, and recovered material bales. Left clean cream card: "INTEGRATED RECYCLING PLANT", headline "Linking Collection, Sorting & Recovery in One Site.", pill "Design Stage Concept".',
      '1:1':
        'Crisp square architectural render of a spotless circular waste-recovery campus under golden daylight. Top headline: "Integrated Recycling Plant", bottom subtle callouts: "Collection · Processing · Recovery · Safe Disposal", label "Design Stage · Brillianex".',
      '9:16':
        'Vertical isometric campus overview stacking clean intake bays at the bottom, covered sorting halls mid-frame, and green recovery buffers rising upward into bright sky. Top text: "One Site. Complete Waste Recovery.", subtle pill "Design Stage · Not Yet Operational".',
    },
    caption:
      'Sustainable waste management demands end-to-end engineering. Our design-stage Integrated Recycling Plant concept unites collection, sorting, resource recovery, and safe disposal inside one connected ecosystem.',
    hashtags: '#IntegratedRecyclingPlant #CircularEconomy #WasteManagementIndia #SustainableCities #GreenTech #BrillianexSolutions',
    defaultPlatforms: ['LinkedIn', 'Instagram'],
  },
  {
    id: 'eco-irp-2',
    category: 'ecosystem',
    brand: 'Integrated Recycling Plant',
    title: 'From Waste to Circular Value',
    badge: 'Design Stage',
    prompts: {
      '16:9':
        'Clean editorial split visual: muted urban waste stream on the left smoothly transitioning through a sleek emerald-and-steel conveyor line into neat, bright recovered resource bales on the right. Headline: "Rethinking Municipal Waste as Recoverable Value.", small badge "Design-Stage Concept · Brillianex Solutions".',
      '1:1':
        'Minimalist emerald-and-cream circular loop infographic surrounding a clean 3D plant emblem: "Collect → Treat → Recover → Reuse". Title: "Circular Sustainability for Indian Cities", subtle label "Planned Venture · Design Stage".',
      '9:16':
        'Vertical daylight poster depicting crisp golden sunlight over green tree-buffered modern recycling infrastructure. Upper text: "From Waste to Resource.", lower clean bullets "Multi-Stream Recovery · Connected via LokSetu · Design Stage", footer "Brillianex Solutions".',
    },
    caption:
      'Modern cities generate complex waste—and deserve cleaner, better-engineered recovery infrastructure. Explore our design-stage blueprint linking sustainable processing directly with city operations.',
    hashtags: '#CircularCities #ZeroWasteVision #SustainabilityIndia #CleanIndia #BrillianexSolutions #DesignStage',
    defaultPlatforms: ['Instagram', 'LinkedIn', 'X'],
  },

  // ---------- FLAGSHIP PRODUCTS (3) ----------
  {
    id: 'flag-overruled',
    category: 'flagship',
    brand: 'Over Ruled',
    title: 'Learn Indian Law by Playing It',
    badge: 'Legal Tech · Preview',
    prompts: {
      '16:9':
        'Vibrant yet sharp dark-navy and warm amber-gold gamified legal-tech banner showing stylized 3D courtroom gavel, glowing story-lesson cards, and moot-court badge tiles floating cleanly around a mobile/tablet screen. Left bold typography: "OVER RULED", headline "Learn Indian Law by Playing It.", feature strip "240+ Quizzes · 24 Animated Stories · 15 Moot Cases · 115 Drafting Briefs · Bilingual", subtle badge "Early Access Preview".',
      '1:1':
        'Sleek editorial square poster showcasing a crisp courtroom balance-scale neon-gold icon surrounded by clean dark UI cards labeled "Stories", "Moots", "Drafting", "Mediation". Headline: "Master Law Beyond Textbooks.", eyebrow "OVER RULED · LEGAL TECH", footer "Built in Lucknow · Brillianex Solutions".',
      '9:16':
        'Energetic vertical mobile poster framed like a sleek game launch screen: bold top title "OVER RULED", subtitle "Indian Law. Played, Not Memorized.", vertical stack of crisp glossy stat badges ("240+ Quiz Questions", "24 Animated Story Lessons", "15 Moot Court Cases", "115 Drafting Briefs", "22 Mediation & Arbitration Cases"), bottom CTA pill "Register for Early Access · 2 Languages".',
    },
    caption:
      'Law doesn’t have to live only inside thick textbooks. Over Ruled lets you watch Indian law unfold as short animated stories, challenge yourself with 240+ quizzes, argue 15 moot court cases, tackle 115 drafting briefs, and step into mediation or arbitration—all in one bilingual game.',
    hashtags: '#OverRuled #LegalTechIndia #LawStudentsIndia #MootCourt #IndianLaw #GamifiedLearning #BrillianexSolutions',
    defaultPlatforms: ['Instagram', 'LinkedIn', 'X', 'WhatsApp'],
  },
  {
    id: 'flag-karsetu',
    category: 'flagship',
    brand: 'KarSetu',
    title: 'Every Ward, Block & Tax Rupee on One Map',
    badge: 'GovTech MVP',
    prompts: {
      '16:9':
        'Executive dark-mode GIS product showcase featuring a glowing aerial ward map of Lucknow divided into sharp emerald, amber, and slate polygons zooming cleanly down to individual block cells and property pins. Right translucent dark text panel: "KARSETU", headline "Every Ward, Block & Tax Rupee on One Live Map.", bullets "Property · Water · Electricity · Road · Land Revenue", subtle tag "Interactive MVP · Brillianex Solutions".',
      '1:1':
        'Crisp square architectural flat-lay showing a dark-mode laptop on warm sandstone displaying Lucknow’s ward efficiency heatmap and bar charts. Top clean header: "KARSETU · Municipal GIS", bold text "From Ward Overview Down to Individual Homes.", footer "Unified Tax Mapping · Lucknow".',
      '9:16':
        'Vertical dark-navy data poster zooming layer-by-layer from City Map → Municipal Ward → Dense Unmapped Block Grid → Verified Property Card. Top headline "KARSETU", "One Map. Every Tax Department.", lower clean pills "Property · Water · Electricity · Road · Land", footer "Interactive MVP · Brillianex Solutions".',
    },
    caption:
      'When property, water, electricity, road, and land revenue records sit in separate offices, visibility disappears. KarSetu unifies Lucknow Municipal Corporation and partner departments on one cross-platform map—from ward level down to individual properties, including block-based estimation for dense unmapped areas.',
    hashtags: '#KarSetu #GovTechIndia #GISMapping #LucknowMunicipal #MunicipalFinance #SmartGovernance #BrillianexSolutions',
    defaultPlatforms: ['LinkedIn', 'X', 'Instagram'],
  },
  {
    id: 'flag-broai',
    category: 'flagship',
    brand: 'Bro AI',
    title: 'Open Frontier AI, Built in India',
    badge: 'In Development',
    prompts: {
      '16:9':
        'Sleek futuristic obsidian-black and luminous cyan/gold hardware-meets-AI editorial visual showing a glowing crystalline neural core connected smoothly by fine light threads to minimalist silhouettes of a smart car, bike helmet, smart glasses, and smartwatch. Left bold text: "BRO AI", headline "Open Frontier AI, Built in India for Everyone.", subline "One Flagship Core · Built-In Tools · Across Your Devices", subtle badge "In Development · Join Waitlist".',
      '1:1':
        'Minimalist ultra-modern dark-mode graphic displaying a luminous trillion-parameter orbital sphere radiating into 5 clean minimal badges: "Create", "Build", "Operate", "Perceive", "Serve". Top headline "Meet Bro AI.", subtitle "Open-Source Frontier Model Family · In Development", footer "Brillianex Solutions".',
      '9:16':
        'Dramatic vertical flagship reveal poster (dark slate, crisp cyan & warm gold rim light) displaying smart glasses, watch, helmet, and connected EV silhouette linked to one glowing central AI orb. Upper text: "BRO AI", "Multilingual. Open. Device-Ready." Bottom pill: "Early Access Opening Soon · Brillianex Solutions".',
    },
    caption:
      'One flagship AI core, designed in India to stay open—with specialized models for creating, building, operating, perceiving, and serving across smart cars, bikes, helmets, glasses, and watches. Bro AI is currently in development, and early access invitations are opening soon.',
    hashtags: '#BroAI #OpenSourceAI #FrontierAI #IndianAI #DeepTechIndia #AIHardware #BrillianexSolutions',
    defaultPlatforms: ['LinkedIn', 'X', 'Instagram', 'WhatsApp'],
  },

  // ---------- 2027 INDIA & MAJOR RELIGION HOLIDAYS ----------
  {
    id: 'hol-newyear-2027',
    category: 'holiday',
    brand: 'Holiday · National',
    title: 'Happy New Year 2027',
    suggestedDate: '2027-01-01',
    dateLabel: 'Fri, 1 Jan 2027',
    prompts: {
      '16:9': 'Sleek dark-navy (#0B1324) and brushed-gold panoramic greeting with golden light arcs curving smoothly over a modern Indian skyline. Bold text: "Happy New Year 2027", subline "Building Smarter, Safer & Greener Cities Together · Brillianex Solutions".',
      '1:1': 'Sleek dark-navy (#0B1324) and brushed-gold editorial greeting showing delicate golden light arcs curving over a modern Indian city skyline at midnight. Centered typography: "Happy New Year 2027", subline "Building Smarter, Safer & Greener Cities Together", footer "Brillianex Solutions".',
      '9:16': 'Dramatic vertical midnight horizon poster with refined golden starburst trails rising above a serene riverfront city silhouette. Upper text: "2027 · Happy New Year". Lower safe-zone line: "New goals. Real-world impact. · Brillianex Solutions".',
    },
    caption: 'Here’s to 2027—a year of purposeful innovation, safer roads, cleaner public spaces, and technology built around real people. Wishing our partners, teams, and communities a remarkable year ahead!',
    hashtags: '#HappyNewYear2027 #NewYear2027 #BrillianexSolutions #SmartCitiesIndia #MadeInIndia',
    defaultPlatforms: ['Instagram', 'LinkedIn', 'X', 'WhatsApp'],
  },
  {
    id: 'hol-sankranti-2027',
    category: 'holiday',
    brand: 'Holiday · Regional',
    title: 'Lohri / Makar Sankranti / Pongal',
    suggestedDate: '2027-01-14',
    dateLabel: '13–14 Jan 2027',
    prompts: {
      '16:9': 'Warm golden-amber sunrise banner with graceful flying kites across an open sky, subtle harvest warmth along the bottom. Bold text: "Happy Makar Sankranti · Lohri · Pongal", date "13–14 January 2027", footer "Brillianex Solutions".',
      '1:1': 'Warm festive golden-amber and deep indigo greeting visual featuring glowing traditional kite silhouettes floating in a sunrise sky above soft sugarcane, marigold, and bonfire warmth. Centered text: "Happy Makar Sankranti", subtitle "Lohri · Pongal · 13–14 Jan 2027", footer "Brillianex Solutions".',
      '9:16': 'Bright vertical dawn sky transitioning from soft navy to warm saffron gold with graceful kites ascending above subtle harvest motifs. Top text: "Happy Makar Sankranti", "13–14 Jan 2027 · Lohri & Pongal". Footer: "Wishing warmth & abundance · Brillianex Solutions".',
    },
    caption: 'From bonfires and kites to sweet harvests across India—wishing everyone warmth, prosperity, and new momentum this Lohri, Makar Sankranti, and Pongal!',
    hashtags: '#MakarSankranti2027 #HappyLohri #HappyPongal #HarvestSeason #BrillianexSolutions',
    defaultPlatforms: ['Instagram', 'WhatsApp', 'LinkedIn'],
  },
  {
    id: 'hol-gurugobind-2027',
    category: 'holiday',
    brand: 'Holiday · Sikhism',
    title: 'Guru Gobind Singh Jayanti',
    suggestedDate: '2027-01-15',
    dateLabel: 'Fri, 15 Jan 2027',
    prompts: {
      '16:9': 'Regal deep-navy (#0B1324) and saffron-gold wide greeting banner with delicate marble lotus arches, soft diya warmth, and a minimal glowing Khanda emblem. Text: "Guru Gobind Singh Jayanti · 15 January 2027", "Celebrating Courage, Wisdom & Selfless Service · Brillianex Solutions".',
      '1:1': 'Minimalist regal deep-navy and warm saffron-gold greeting card with delicate lotus arches, warm diya glow, and a geometric Khanda motif. Text: "Guru Gobind Singh Jayanti", "15 January 2027", "Celebrating Courage, Wisdom & Selfless Service", footer "Brillianex Solutions".',
      '9:16': 'Elegant vertical poster featuring a golden-lit twilight horizon above an intricate marble pavilion silhouette illuminated by warm lamps. Upper text: "Guru Gobind Singh Jayanti · 15 January 2027". Lower line: "Strength in truth. Grace in service. · Brillianex Solutions".',
    },
    caption: 'On the Prakash Purab of Sri Guru Gobind Singh Ji, may his teachings of courage, equality, and selfless service inspire every decision we make—for our teams and our communities.',
    hashtags: '#GuruGobindSinghJayanti #PrakashPurab #Sikhism #Seva #BrillianexSolutions',
    defaultPlatforms: ['Instagram', 'LinkedIn', 'WhatsApp'],
  },
  {
    id: 'hol-republic-2027',
    category: 'holiday',
    brand: 'Holiday · National',
    title: 'Republic Day',
    suggestedDate: '2027-01-26',
    dateLabel: 'Tue, 26 Jan 2027',
    prompts: {
      '16:9': 'Regal dark-slate panoramic banner with sleek flowing saffron, white, and emerald ribbons behind a subtle navy Ashoka Chakra motif over a modern Indian skyline. Bold text: "Happy Republic Day · 26 January 2027", "Pride in Our Constitution. Progress Through Innovation. · Brillianex Solutions".',
      '1:1': 'Regal dark-slate and minimalist tricolour editorial graphic featuring soft ribbons of saffron, crisp white, and deep emerald behind a subtle Ashoka Chakra motif. Centered bold text: "Happy Republic Day", "26 January 2027", "Brillianex Solutions".',
      '9:16': 'Elevated vertical morning tribute showing clean tricolour light streaks rising across a dawn sky above a dignified minimalist heritage dome silhouette. Upper text: "Happy Republic Day · 26 January 2027". Lower line: "Building responsibly for India · Brillianex Solutions".',
    },
    caption: 'On our 78th Republic Day, we celebrate the constitutional values that unite our diverse nation—and reaffirm our commitment to building trustworthy, people-first technology from India, for India.',
    hashtags: '#RepublicDay2027 #26January #HappyRepublicDay #ProudlyIndian #DigitalIndia #BrillianexSolutions',
    defaultPlatforms: ['Instagram', 'LinkedIn', 'X', 'WhatsApp'],
  },
  {
    id: 'hol-shivratri-2027',
    category: 'holiday',
    brand: 'Holiday · Hinduism',
    title: 'Maha Shivratri',
    suggestedDate: '2027-03-06',
    dateLabel: 'Sat, 6 Mar 2027',
    prompts: {
      '16:9': 'Serene wide cosmic-indigo and muted silver-gold design with a delicate crescent moon over misty mountain ridges. Text: "Maha Shivratri · 6 March 2027", "Stillness, Strength & Inner Clarity · Brillianex Solutions".',
      '1:1': 'Tranquil deep cosmic-indigo and muted silver-gold minimalist design featuring a delicate crescent moon above misty mountain silhouettes. Centered text: "Maha Shivratri", "6 March 2027", "Stillness, Strength & Inner Clarity", footer "Brillianex Solutions".',
      '9:16': 'Serene vertical night-sky greeting depicting calm silver moonlight glowing across mist-veiled peaks beneath subtle stars. Upper text: "Maha Shivratri · 6 March 2027". Bottom line: "Wishing peace & wisdom · Brillianex Solutions".',
    },
    caption: 'Warm wishes on Maha Shivratri. May this auspicious night inspire inner stillness, resilience, and clarity of purpose.',
    hashtags: '#MahaShivratri2027 #HarHarMahadev #PeaceAndClarity #BrillianexSolutions',
    defaultPlatforms: ['Instagram', 'WhatsApp'],
  },
  {
    id: 'hol-eidfitr-2027',
    category: 'holiday',
    brand: 'Holiday · Islam',
    title: 'Eid-ul-Fitr',
    suggestedDate: '2027-03-10',
    dateLabel: 'Wed, 10 Mar 2027*',
    note: 'Subject to moon sighting',
    prompts: {
      '16:9': 'Refined midnight-emerald and brushed-gold wide greeting banner featuring a delicate crescent moon, subtle geometric jaali lattice framing, and softly glowing brass lanterns. Text: "Eid Mubarak · Eid-ul-Fitr · 10 March 2027", footer "Brillianex Solutions".',
      '1:1': 'Refined midnight-emerald and brushed-gold greeting design featuring a crisp crescent moon, subtle jaali lattice framing, and glowing lanterns. Text: "Eid Mubarak", "Eid-ul-Fitr · 10 March 2027", "Peace, Gratitude & Shared Prosperity", footer "Brillianex Solutions".',
      '9:16': 'Vertical twilight sky transitioning from deep teal-navy to warm horizon gold with a thin crescent moon above sleek mosque arch silhouettes and warm lights. Text: "Eid Mubarak · 10 March 2027". Footer: "Wishing peace & togetherness · Brillianex Solutions".',
    },
    caption: 'Wishing you and your loved ones a peaceful and joyous Eid-ul-Fitr. May the season bring warmth, clarity, and shared prosperity to every home.',
    hashtags: '#EidMubarak #EidUlFitr2027 #PeaceAndHarmony #BrillianexSolutions #Lucknow',
    defaultPlatforms: ['Instagram', 'LinkedIn', 'X', 'WhatsApp'],
  },
  {
    id: 'hol-navroz-2027',
    category: 'holiday',
    brand: 'Holiday · Zoroastrianism',
    title: 'Jamshedi Navroz',
    suggestedDate: '2027-03-21',
    dateLabel: 'Sun, 21 Mar 2027',
    prompts: {
      '16:9': 'Bright refined spring banner on warm charcoal with fresh emerald leaves, blooming almond blossoms, and golden sunrise rays. Text: "Navroz Mubarak · 21 March 2027", "Good Thoughts · Good Words · Good Deeds · Brillianex Solutions".',
      '1:1': 'Bright spring greeting visual on warm charcoal with emerald leaves, almond blossoms, and golden sunrise rays. Centered text: "Navroz Mubarak", "21 March 2027", "Good Thoughts · Good Words · Good Deeds", footer "Brillianex Solutions".',
      '9:16': 'Elegant vertical spring poster with a soft dawn sky illuminating delicate floral botanical branches framing clean central text: "Navroz Mubarak · 21 March 2027". Lower line: "New beginnings rooted in kindness · Brillianex Solutions".',
    },
    caption: 'Wishing everyone celebrating Jamshedi Navroz a vibrant year ahead guided by good thoughts, good words, and good deeds.',
    hashtags: '#NavrozMubarak #JamshediNavroz #ParsiNewYear #BrillianexSolutions',
    defaultPlatforms: ['Instagram', 'LinkedIn'],
  },
  {
    id: 'hol-holi-2027',
    category: 'holiday',
    brand: 'Holiday · Hinduism',
    title: 'Holi',
    suggestedDate: '2027-03-22',
    dateLabel: 'Mon, 22 Mar 2027',
    note: 'Holika Dahan on 21 Mar',
    prompts: {
      '16:9': 'Wide sophisticated dark-slate studio background with clean, graceful bursts of saffron, magenta, cyan, and gold gulal framing bold white text: "Happy Holi · 22 March 2027", "Celebrating Colour, Community & Fresh Starts · Brillianex Solutions".',
      '1:1': 'Sophisticated dark-slate background lit by graceful bursts of saffron, magenta, cyan, and gold dry powder suspended in mid-air. Centered white text: "Happy Holi", "22 March 2027", "Celebrating Colour, Community & Fresh Starts", footer "Brillianex Solutions".',
      '9:16': 'Vertical artistic splash of luminous saffron, coral, emerald, and sky-blue gulal curling around the edges of a deep-indigo frame. Center text: "Happy Holi · 22 March 2027". Lower safe-zone: "May your year shine bright · Brillianex Solutions".',
    },
    caption: 'Here’s to brighter streets, stronger communities, and a colourful year ahead. Wishing everyone a joyful and safe Holi!',
    hashtags: '#HappyHoli2027 #FestivalOfColours #SafeHoli #BrillianexSolutions',
    defaultPlatforms: ['Instagram', 'LinkedIn', 'X', 'WhatsApp'],
  },
  {
    id: 'hol-goodfriday-2027',
    category: 'holiday',
    brand: 'Holiday · Christianity',
    title: 'Good Friday',
    suggestedDate: '2027-03-26',
    dateLabel: 'Fri, 26 Mar 2027',
    prompts: {
      '16:9': 'Quiet dignified charcoal-navy and soft warm-cream wide greeting with subtle dawn rays behind an olive branch and minimalist cross silhouette. Text: "Good Friday · 26 March 2027", "Reflection, Compassion & Grace · Brillianex Solutions".',
      '1:1': 'Quiet dignified charcoal-navy and warm-cream minimalist greeting featuring subtle dawn light rays behind a geometric olive branch and delicate cross silhouette. Text: "Good Friday", "26 March 2027", "Reflection, Compassion & Grace", footer "Brillianex Solutions".',
      '9:16': 'Calm vertical twilight composition with soft warm light gently illuminating a serene horizon framed by minimal botanical shadows. Text: "Good Friday · 26 March 2027". Footer: "Wishing peace & reflection · Brillianex Solutions".',
    },
    caption: 'Wishing everyone observing Good Friday a peaceful day of quiet reflection, compassion, and grace.',
    hashtags: '#GoodFriday2027 #Reflection #PeaceAndGrace #BrillianexSolutions',
    defaultPlatforms: ['Instagram', 'LinkedIn'],
  },
  {
    id: 'hol-easter-2027',
    category: 'holiday',
    brand: 'Holiday · Christianity',
    title: 'Easter Sunday',
    suggestedDate: '2027-03-28',
    dateLabel: 'Sun, 28 Mar 2027',
    prompts: {
      '16:9': 'Calm morning-gold minimalist banner with soft rays of dawn light shining across white lilies and olive branches on warm slate-cream. Text: "Happy Easter · 28 March 2027", "Hope, Renewal & Peace · Brillianex Solutions".',
      '1:1': 'Calm morning-gold minimalist editorial greeting with soft rays of dawn light across white lilies and olive branches. Centered text: "Happy Easter", "28 March 2027", "Hope, Renewal & Peace", footer "Brillianex Solutions".',
      '9:16': 'Serene vertical sunrise graphic with warm pastel gold light breaking gently over a tranquil horizon and minimal white lilies. Text: "Happy Easter · 28 March 2027". Lower line: "Wishing renewal & bright days · Brillianex Solutions".',
    },
    caption: 'Wishing peace, hope, and renewed energy to all our colleagues, partners, and friends celebrating Easter Sunday.',
    hashtags: '#HappyEaster2027 #EasterSunday #HopeAndRenewal #BrillianexSolutions',
    defaultPlatforms: ['Instagram', 'LinkedIn', 'WhatsApp'],
  },
  {
    id: 'hol-baisakhi-2027',
    category: 'holiday',
    brand: 'Holiday · Sikhism',
    title: 'Baisakhi / Khalsa Sajna Divas',
    suggestedDate: '2027-04-14',
    dateLabel: 'Wed, 14 Apr 2027',
    prompts: {
      '16:9': 'Radiant golden-hour panoramic illustration of swaying ripe wheat fields framed by warm saffron and royal navy borders with marigold garlands and a minimal Khanda accent. Text: "Happy Baisakhi · Khalsa Sajna Divas · 14 April 2027", footer "Brillianex Solutions".',
      '1:1': 'Radiant golden-hour illustration of ripe wheat fields framed by saffron and royal navy borders with marigold accents and minimal Khanda motif. Text: "Happy Baisakhi", "Khalsa Sajna Divas · 14 April 2027", "Harvest, Harmony & New Beginnings", footer "Brillianex Solutions".',
      '9:16': 'Warm vertical poster capturing sunlit golden wheat swaying against a twilight-blue and amber sky with floating marigold petals. Upper text: "Happy Baisakhi · 14 April 2027". Footer: "Honouring harvest & unity · Brillianex Solutions".',
    },
    caption: 'Wishing everyone a joyful Baisakhi and Khalsa Sajna Divas. May this harvest season bring abundance, gratitude, and collective progress to every household.',
    hashtags: '#HappyBaisakhi #Vaisakhi2027 #KhalsaSajnaDivas #Sikhism #BrillianexSolutions',
    defaultPlatforms: ['Instagram', 'LinkedIn', 'WhatsApp'],
  },
  {
    id: 'hol-ambedkar-2027',
    category: 'holiday',
    brand: 'Holiday · National',
    title: 'Ambedkar Jayanti',
    suggestedDate: '2027-04-14',
    dateLabel: 'Wed, 14 Apr 2027',
    prompts: {
      '16:9': 'Dignified royal-blue (#173068) and brushed-gold wide editorial graphic with clean geometric pillars of light symbolizing equality and justice. Text: "Ambedkar Jayanti · 14 April 2027", "Equality · Education · Empowerment · Brillianex Solutions".',
      '1:1': 'Dignified royal-blue (#173068) and brushed-gold minimalist editorial graphic featuring clean geometric pillars of light. Centered text: "Ambedkar Jayanti", "14 April 2027", "Equality · Education · Empowerment", footer "Brillianex Solutions".',
      '9:16': 'Bold minimal vertical royal-blue poster with subtle golden architectural lines converging upward toward clarity. Text: "Ambedkar Jayanti · 14 April 2027". Lower quote: "Honouring justice & equal opportunity · Brillianex Solutions".',
    },
    caption: 'Remembering Bharat Ratna Dr. B. R. Ambedkar on his birth anniversary. May his vision of equality, dignity, and inclusive progress continue to guide the systems and institutions we build.',
    hashtags: '#AmbedkarJayanti2027 #DrBRAmbedkar #EqualityAndJustice #BrillianexSolutions',
    defaultPlatforms: ['LinkedIn', 'Instagram', 'X'],
  },
  {
    id: 'hol-ramnavami-2027',
    category: 'holiday',
    brand: 'Holiday · Hinduism',
    title: 'Ram Navami',
    suggestedDate: '2027-04-15',
    dateLabel: 'Thu, 15 Apr 2027',
    prompts: {
      '16:9': 'Warm saffron, ivory, and burnished-gold wide greeting framed by heritage sandstone arch geometry, glowing soft diyas, and delicate marigold accents. Text: "Happy Ram Navami · 15 April 2027", footer "Brillianex Solutions".',
      '1:1': 'Warm saffron, ivory, and burnished-gold minimalist greeting with sandstone arch geometry, glowing diyas, and marigold accents. Text: "Happy Ram Navami", "15 April 2027", "Righteousness, Kindness & Courage", footer "Brillianex Solutions".',
      '9:16': 'Serene vertical morning glow through delicately carved heritage sandstone arches draped softly with warm marigolds. Text: "Happy Ram Navami · 15 April 2027". Footer: "Wishing grace & harmony · Brillianex Solutions".',
    },
    caption: 'Wishing you and your families warmth, harmony, and strength on the auspicious occasion of Ram Navami.',
    hashtags: '#RamNavami2027 #ShreeRam #IndianFestivals #BrillianexSolutions',
    defaultPlatforms: ['Instagram', 'WhatsApp', 'LinkedIn'],
  },
  {
    id: 'hol-mahavir-2027',
    category: 'holiday',
    brand: 'Holiday · Jainism',
    title: 'Mahavir Jayanti',
    suggestedDate: '2027-04-19',
    dateLabel: 'Mon, 19 Apr 2027*',
    note: '18 Apr in some calendars',
    prompts: {
      '16:9': 'Serene ivory, soft gold, and muted sandstone wide minimalist card featuring delicate lotus petals and calm warm light. Text: "Mahavir Jayanti · 19 April 2027", "Ahimsa · Truth · Compassion · Brillianex Solutions".',
      '1:1': 'Serene ivory, soft gold, and muted sandstone minimalist card featuring delicate lotus petals and circular halo geometry. Text: "Mahavir Jayanti", "19 April 2027", "Ahimsa · Truth · Compassion", footer "Brillianex Solutions".',
      '9:16': 'Peaceful vertical visual showing a softly glowing white lotus rising from calm reflective water beneath gentle golden light. Text: "Mahavir Jayanti · 19 April 2027". Lower line: "Progress built on empathy and peace · Brillianex Solutions".',
    },
    caption: 'On Mahavir Jayanti, we reflect on the timeless values of non-violence, honesty, and compassion—principles that shape responsible innovation and harmonious cities.',
    hashtags: '#MahavirJayanti2027 #Ahimsa #Jainism #BrillianexSolutions',
    defaultPlatforms: ['Instagram', 'LinkedIn'],
  },
  {
    id: 'hol-eidadha-2027',
    category: 'holiday',
    brand: 'Holiday · Islam',
    title: 'Eid-ul-Adha',
    suggestedDate: '2027-05-17',
    dateLabel: 'Mon, 17 May 2027*',
    note: 'Subject to moon sighting',
    prompts: {
      '16:9': 'Deep slate-teal and warm champagne-gold wide geometric card inspired by subtle star patterns, minimal crescent, and soft ambient glow. Text: "Eid-ul-Adha Mubarak · 17 May 2027", footer "Brillianex Solutions".',
      '1:1': 'Deep slate-teal and warm champagne-gold geometric greeting card with subtle Islamic star patterns, crescent, and warm ambient glow. Text: "Eid-ul-Adha Mubarak", "17 May 2027", "Gratitude, Generosity & Unity", footer "Brillianex Solutions".',
      '9:16': 'Elegant vertical dusk sky framed by slender arched silhouettes and hanging brass lanterns emitting warm amber radiance. Text: "Eid-ul-Adha Mubarak · 17 May 2027". Footer: "May generosity and peace fill every home · Brillianex Solutions".',
    },
    caption: 'Eid-ul-Adha Mubarak to you and your families. May this auspicious occasion strengthen bonds of kindness, humility, and community across all neighborhoods.',
    hashtags: '#EidUlAdha2027 #BakridMubarak #Gratitude #BrillianexSolutions',
    defaultPlatforms: ['Instagram', 'LinkedIn', 'WhatsApp'],
  },
  {
    id: 'hol-buddha-2027',
    category: 'holiday',
    brand: 'Holiday · Buddhism',
    title: 'Buddha Purnima',
    suggestedDate: '2027-05-20',
    dateLabel: 'Thu, 20 May 2027',
    prompts: {
      '16:9': 'Tranquil night-indigo and soft moonlight-gold wide design featuring a luminous full moon reflecting smoothly over still water alongside a Bodhi leaf silhouette. Text: "Buddha Purnima · 20 May 2027", "Mindfulness · Wisdom · Peace · Brillianex Solutions".',
      '1:1': 'Tranquil night-indigo and moonlight-gold minimalist design featuring a glowing full moon over still water with a single Bodhi leaf silhouette. Text: "Buddha Purnima", "20 May 2027", "Mindfulness · Wisdom · Peace", footer "Brillianex Solutions".',
      '9:16': 'Calming vertical illustration of a glowing full moon framed by overhanging Bodhi branches above a mirror-still lotus pond. Text: "Buddha Purnima · 20 May 2027". Lower line: "Clarity and compassion · Brillianex Solutions".',
    },
    caption: 'Warm wishes on Buddha Purnima. May the light of wisdom, mindfulness, and inner calm guide us toward wiser, kinder cities and communities.',
    hashtags: '#BuddhaPurnima2027 #Vesak #PeaceAndWisdom #Buddhism #BrillianexSolutions',
    defaultPlatforms: ['Instagram', 'LinkedIn'],
  },
  {
    id: 'hol-muharram-2027',
    category: 'holiday',
    brand: 'Holiday · Islam',
    title: 'Muharram',
    suggestedDate: '2027-06-16',
    dateLabel: 'Wed, 16 Jun 2027*',
    note: 'Solemn day · moon sighting',
    prompts: {
      '16:9': 'Respectful obsidian-slate and muted antique-gold wide minimalist graphic with quiet fine borders and soft moon glow—no celebratory fireworks. Text: "Muharram · 16 June 2027 · Day of Remembrance", "Honouring Truth, Sacrifice & Resilience · Brillianex Solutions".',
      '1:1': 'Respectful obsidian-slate and muted antique-gold minimalist design with delicate fine border lines and soft moon glow. Text: "Muharram", "16 June 2027 · Day of Remembrance", "Honouring Truth, Sacrifice & Resilience", footer "Brillianex Solutions".',
      '9:16': 'Solemn minimal vertical twilight slate background with quiet amber glow along the lower horizon. Centered text: "Muharram · 16 June 2027", lower line "In quiet remembrance of courage and truth · Brillianex Solutions".',
    },
    caption: 'Observing Muharram in quiet remembrance of resilience, truth, and sacrifice. May peace and compassion prevail across every community.',
    hashtags: '#Muharram2027 #Remembrance #PeaceAndUnity #BrillianexSolutions',
    defaultPlatforms: ['LinkedIn', 'X'],
  },
  {
    id: 'hol-independence-2027',
    category: 'holiday',
    brand: 'Holiday · National',
    title: 'Independence Day',
    suggestedDate: '2027-08-15',
    dateLabel: 'Sun, 15 Aug 2027',
    prompts: {
      '16:9': 'Iconic minimalist night-to-dawn panoramic editorial tribute showing a sleek Indian skyline lit with subtle saffron, white, and emerald light beneath a golden Ashoka Chakra glow. Text: "Happy Independence Day · 15 August 2027", "Engineering India’s Tomorrow · Brillianex Solutions".',
      '1:1': 'Iconic minimalist dawn editorial tribute showing a sleek Indian city horizon lit gracefully in saffron, white, and emerald lights beneath a refined Ashoka Chakra glow. Text: "Happy Independence Day", "15 August 2027", footer "Brillianex Solutions".',
      '9:16': 'Dramatic vertical golden sunrise breaking across subtle tricolour clouds above a modern Indian bridge and heritage skyline silhouette. Upper text: "Happy Independence Day · 15 August 2027". Footer: "Innovating from India for the world · Brillianex Solutions".',
    },
    caption: 'Freedom gives us the responsibility to build better—smarter infrastructure, fairer systems, and more livable cities for generations to come. Happy 81st Independence Day, India!',
    hashtags: '#IndependenceDay2027 #15August #ProudIndian #BuiltInIndia #BrillianexSolutions',
    defaultPlatforms: ['Instagram', 'LinkedIn', 'X', 'WhatsApp'],
  },
  {
    id: 'hol-eidemilad-2027',
    category: 'holiday',
    brand: 'Holiday · Islam',
    title: 'Eid-e-Milad / Milad-un-Nabi',
    suggestedDate: '2027-08-15',
    dateLabel: 'Sun, 15 Aug 2027*',
    note: 'Subject to moon sighting',
    prompts: {
      '16:9': 'Refined emerald-green and champagne-gold wide geometric greeting with delicate crescent detail, glowing brass lantern, and clean jaali lattice borders. Text: "Eid-e-Milad Mubarak · 15 August 2027", footer "Brillianex Solutions".',
      '1:1': 'Refined emerald-green and champagne-gold geometric greeting design with crescent detail, glowing brass lantern, and jaali lattice borders. Text: "Eid-e-Milad Mubarak", "15 August 2027", "Mercy, Kindness & Brotherhood", footer "Brillianex Solutions".',
      '9:16': 'Serene vertical evening sky in deep teal-emerald accented by delicate hanging lantern glow and slender arch silhouettes. Text: "Eid-e-Milad Mubarak · 15 August 2027". Footer: "Wishing peace & kindness · Brillianex Solutions".',
    },
    caption: 'Warm wishes on Eid-e-Milad. May the values of mercy, kindness, and brotherhood strengthen every community we serve.',
    hashtags: '#EidEMilad2027 #MiladUnNabi #PeaceAndBrotherhood #BrillianexSolutions',
    defaultPlatforms: ['Instagram', 'WhatsApp'],
  },
  {
    id: 'hol-rakhi-2027',
    category: 'holiday',
    brand: 'Holiday · Cultural',
    title: 'Raksha Bandhan',
    suggestedDate: '2027-08-17',
    dateLabel: 'Tue, 17 Aug 2027',
    prompts: {
      '16:9': 'Warm deep-burgundy, ivory, and brushed-gold wide editorial greeting highlighting an artisan braided rakhi motif with marigold petals. Text: "Happy Raksha Bandhan · 17 August 2027", "Celebrating Bonds of Trust & Care · Brillianex Solutions".',
      '1:1': 'Warm deep-burgundy, ivory, and brushed-gold greeting card highlighting an elegant artisan braided rakhi motif with subtle marigold petals. Text: "Happy Raksha Bandhan", "17 August 2027", "Celebrating Bonds of Trust & Care", footer "Brillianex Solutions".',
      '9:16': 'Minimal vertical design featuring a softly lit handcrafted golden-silk rakhi resting gracefully across warm sandstone texture with blurred festive lamps. Text: "Happy Raksha Bandhan · 17 August 2027". Footer: "Wishing warmth & togetherness · Brillianex Solutions".',
    },
    caption: 'Celebrating the timeless bond of trust, support, and care that ties families—and strong teams—together. Happy Raksha Bandhan!',
    hashtags: '#RakshaBandhan2027 #BondsOfTrust #FestiveIndia #BrillianexSolutions',
    defaultPlatforms: ['Instagram', 'WhatsApp', 'LinkedIn'],
  },
  {
    id: 'hol-janmashtami-2027',
    category: 'holiday',
    brand: 'Holiday · Hinduism',
    title: 'Janmashtami',
    suggestedDate: '2027-08-25',
    dateLabel: 'Wed, 25 Aug 2027',
    prompts: {
      '16:9': 'Regal midnight-blue and peacock-teal wide design showcasing a luminous peacock feather beside a brushed-gold flute under twinkling starlight. Text: "Happy Janmashtami · 25 August 2027", footer "Brillianex Solutions".',
      '1:1': 'Regal midnight-blue and glowing peacock-teal minimalist design showcasing a luminous peacock feather beside a brushed-gold flute. Text: "Happy Janmashtami", "25 August 2027", "Joy, Wisdom & Righteous Action", footer "Brillianex Solutions".',
      '9:16': 'Serene vertical night composition bathed in deep royal blue with an iridescent glowing peacock feather curling softly below golden stardust. Text: "Happy Janmashtami · 25 August 2027". Footer: "Wishing joy & harmony · Brillianex Solutions".',
    },
    caption: 'Wishing everyone a joyful Krishna Janmashtami filled with wisdom, warmth, and positive energy.',
    hashtags: '#Janmashtami2027 #KrishnaJanmashtami #FestiveVibes #BrillianexSolutions',
    defaultPlatforms: ['Instagram', 'WhatsApp'],
  },
  {
    id: 'hol-ganesh-2027',
    category: 'holiday',
    brand: 'Holiday · Hinduism',
    title: 'Ganesh Chaturthi',
    suggestedDate: '2027-09-04',
    dateLabel: 'Sat, 4 Sep 2027',
    prompts: {
      '16:9': 'Refined terracotta-saffron, charcoal, and warm gold wide greeting depicting a single-line golden Lord Ganesha silhouette surrounded by glowing lotus petals. Text: "Happy Ganesh Chaturthi · 4 September 2027", footer "Brillianex Solutions".',
      '1:1': 'Refined terracotta-saffron, charcoal, and warm gold minimalist greeting depicting an artistic single-line golden Lord Ganesha silhouette surrounded by subtle glowing lotus petals. Text: "Happy Ganesh Chaturthi", "4 September 2027", footer "Brillianex Solutions".',
      '9:16': 'Elegant vertical festive poster featuring a warm-gold minimalist Ganesha motif framed by gentle glowing earthen lamps at dusk. Text: "Happy Ganesh Chaturthi · 4 September 2027". Footer: "New beginnings · Brillianex Solutions".',
    },
    caption: 'Wishing you and your families an auspicious Ganesh Chaturthi! May wisdom, clarity, and good fortune accompany every new beginning.',
    hashtags: '#GaneshChaturthi2027 #GanpatiBappaMorya #NewBeginnings #BrillianexSolutions',
    defaultPlatforms: ['Instagram', 'LinkedIn', 'WhatsApp'],
  },
  {
    id: 'hol-gandhi-2027',
    category: 'holiday',
    brand: 'Holiday · National',
    title: 'Gandhi Jayanti',
    suggestedDate: '2027-10-02',
    dateLabel: 'Sat, 2 Oct 2027',
    prompts: {
      '16:9': 'Clean minimalist warm-cream, slate, and subtle tricolour wide tribute showcasing classic round wire-frame spectacles silhouette on crisp cotton-paper texture. Text: "Gandhi Jayanti · 2 October 2027", "Simplicity · Truth · Clean Cities · Brillianex Solutions".',
      '1:1': 'Clean minimalist warm-cream, slate, and subtle tricolour editorial tribute showcasing round wire-frame spectacles silhouette and delicate charkha geometric line accent. Text: "Gandhi Jayanti", "2 October 2027", "Simplicity · Truth · Clean Cities", footer "Brillianex Solutions".',
      '9:16': 'Calm vertical heritage-ivory poster with subtle line art of classic round spectacles and soft morning shadows across linen texture. Text: "Gandhi Jayanti · 2 October 2027". Footer: "Be the change for cleaner cities · Brillianex Solutions".',
    },
    caption: 'Honouring Mahatma Gandhi on his birth anniversary—remembering that truth, simplicity, and civic cleanliness remain the strongest foundation for every modern city.',
    hashtags: '#GandhiJayanti2027 #2October #SwachhBharat #BrillianexSolutions',
    defaultPlatforms: ['LinkedIn', 'Instagram', 'X'],
  },
  {
    id: 'hol-dussehra-2027',
    category: 'holiday',
    brand: 'Holiday · Hinduism',
    title: 'Dussehra / Vijayadashami',
    suggestedDate: '2027-10-09',
    dateLabel: 'Sat, 9 Oct 2027',
    prompts: {
      '16:9': 'Bold royal charcoal and burnished-gold wide graphic featuring a refined golden bow-and-arrow silhouette emerging from subtle warm light rays. Text: "Happy Dussehra · Vijayadashami · 9 October 2027", footer "Brillianex Solutions".',
      '1:1': 'Bold royal charcoal and burnished-gold graphic featuring a refined golden bow-and-arrow silhouette with warm light rays and marigold accents. Text: "Happy Dussehra", "9 October 2027", "Victory of Light & Integrity", footer "Brillianex Solutions".',
      '9:16': 'Dramatic vertical festive dusk poster with warm golden sparks curving upward across a sleek dark indigo sky. Text: "Happy Dussehra · 9 October 2027". Lower line: "May truth always prevail · Brillianex Solutions".',
    },
    caption: 'Wishing you and your team a meaningful Vijayadashami. May courage, clarity, and integrity continue to triumph in every endeavor.',
    hashtags: '#HappyDussehra2027 #Vijayadashami #FestiveIndia #BrillianexSolutions',
    defaultPlatforms: ['Instagram', 'LinkedIn', 'WhatsApp'],
  },
  {
    id: 'hol-diwali-2027',
    category: 'holiday',
    brand: 'Holiday · Hinduism & Sikhism',
    title: 'Diwali & Bandi Chhor Divas',
    suggestedDate: '2027-10-29',
    dateLabel: 'Fri, 29 Oct 2027',
    prompts: {
      '16:9': 'Luxurious dark-navy and warm amber-gold panoramic greeting showing glowing earthen diyas along a sandstone ledge overlooking a twilight river reflection. Text: "Happy Diwali & Bandi Chhor Divas · 29 October 2027", "Light, Freedom & Shared Joy · Brillianex Solutions".',
      '1:1': 'Luxurious dark-navy and amber-gold greeting showing rows of glowing traditional earthen diyas along a sandstone ledge overlooking a twilight river reflection. Centered text: "Happy Diwali & Bandi Chhor Divas", "29 October 2027", footer "Brillianex Solutions".',
      '9:16': 'Vertical twilight motif blending softly glowing golden diyas in the foreground with a warm-lit sandstone pavilion and ascending lanterns against indigo sky. Text: "Happy Diwali & Bandi Chhor Divas · 29 October 2027". Footer: "Wishing brighter, safer streets · Brillianex Solutions".',
    },
    caption: 'Two radiant celebrations, one shared spirit of light and freedom. Wishing everyone a bright, safe, and prosperous Diwali and Bandi Chhor Divas!',
    hashtags: '#HappyDiwali2027 #BandiChhorDivas #FestivalOfLights #Sikhism #SafeDiwali #BrillianexSolutions',
    defaultPlatforms: ['Instagram', 'LinkedIn', 'X', 'WhatsApp'],
  },
  {
    id: 'hol-gurunanak-2027',
    category: 'holiday',
    brand: 'Holiday · Sikhism',
    title: 'Guru Nanak Jayanti',
    suggestedDate: '2027-11-14',
    dateLabel: 'Sun, 14 Nov 2027',
    prompts: {
      '16:9': 'Peaceful dawn-gold and deep slate-blue wide greeting depicting a serene white marble dome reflection over still golden water with subtle oil lamps. Text: "Guru Nanak Jayanti · 14 November 2027", "Ek Onkar · Peace, Equality & Service · Brillianex Solutions".',
      '1:1': 'Peaceful dawn-gold and deep slate-blue greeting card depicting a serene white marble dome reflection over still golden water with glowing lamps. Text: "Guru Nanak Jayanti", "14 November 2027", "Ek Onkar · Peace, Equality & Service", footer "Brillianex Solutions".',
      '9:16': 'Serene vertical sunrise poster with luminous golden light rippling calmly across water toward minimalist arched silhouettes in morning mist. Text: "Guru Nanak Jayanti · 14 November 2027". Footer: "Honouring unity, humility & truth · Brillianex Solutions".',
    },
    caption: 'On the auspicious occasion of Guru Nanak Gurpurab, may we carry forward the message of oneness, honest work, and sharing with those around us.',
    hashtags: '#GuruNanakJayanti2027 #Gurpurab #EkOnkar #Sikhism #BrillianexSolutions',
    defaultPlatforms: ['Instagram', 'LinkedIn', 'WhatsApp'],
  },
  {
    id: 'hol-hanukkah-2027',
    category: 'holiday',
    brand: 'Holiday · Judaism',
    title: 'Hanukkah',
    suggestedDate: '2027-12-24',
    dateLabel: '24 Dec 2027 – 1 Jan 2028',
    note: 'Begins sundown Dec 24',
    prompts: {
      '16:9': 'Minimalist midnight-blue and warm silver-gold panoramic greeting showcasing a sleek contemporary menorah glowing softly against dark slate. Text: "Happy Hanukkah · 24 Dec 2027 – 1 Jan 2028", "Eight Nights of Light, Hope & Warmth · Brillianex Solutions".',
      '1:1': 'Minimalist midnight-blue and silver-gold editorial greeting showcasing a sleek contemporary menorah with delicate candlelight bokeh. Text: "Happy Hanukkah", "24 Dec 2027 – 1 Jan 2028", "Eight Nights of Light, Hope & Warmth", footer "Brillianex Solutions".',
      '9:16': 'Refined vertical night greeting with warm golden candle flames rising cleanly from a minimalist brass menorah illuminating deep navy space above. Text: "Happy Hanukkah · 24 Dec 2027 – 1 Jan 2028". Footer: "Wishing light & joy · Brillianex Solutions".',
    },
    caption: 'Warm wishes to everyone celebrating Hanukkah around the world. May the Festival of Lights fill your homes with hope, warmth, and lasting peace.',
    hashtags: '#HappyHanukkah2027 #FestivalOfLights #Hanukkah #BrillianexSolutions',
    defaultPlatforms: ['LinkedIn', 'Instagram', 'X'],
  },
  {
    id: 'hol-christmas-2027',
    category: 'holiday',
    brand: 'Holiday · Christianity',
    title: 'Christmas',
    suggestedDate: '2027-12-25',
    dateLabel: 'Sat, 25 Dec 2027',
    prompts: {
      '16:9': 'Sleek modern dark-pine and brushed-gold wide greeting banner featuring minimalist fir-branch accents, golden starlight bokeh, and geometric line framing. Text: "Merry Christmas · 25 December 2027", "Warmth, Peace & Goodwill to All · Brillianex Solutions".',
      '1:1': 'Sleek modern dark-pine and brushed-gold greeting card featuring subtle minimalist fir-branch accents, delicate golden starlight bokeh, and geometric line framing. Text: "Merry Christmas", "25 December 2027", footer "Brillianex Solutions".',
      '9:16': 'Elegant vertical winter-evening poster with soft golden light specks illuminating minimalist evergreen silhouettes under a deep twilight-emerald sky. Text: "Merry Christmas · 25 December 2027". Footer: "Wishing joyful moments · Brillianex Solutions".',
    },
    caption: 'Wishing you, your families, and your teams a joyful Christmas filled with warmth, gratitude, and bright horizons ahead.',
    hashtags: '#MerryChristmas2027 #SeasonsGreetings #Christmas #BrillianexSolutions',
    defaultPlatforms: ['Instagram', 'LinkedIn', 'X', 'WhatsApp'],
  },
];
