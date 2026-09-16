/* ============================================================================
   WAHJ / وهج — CONTENT LAYER
   ----------------------------------------------------------------------------
   El file da howa el single source of truth lel content beta3 el site kolo.
   Mat-fasol 3an el UI 3amd 3ashan ykoon momken yet-3awwad be CMS
   (Sanity / Contentful / Strapi / Supabase) men gher ay taghyeer fel views.

   CONTENT INTEGRITY NOTE
   El facts elly fel COMPANY et-akhat men el WAHJ company profile elly et-waffar.
   Ay 7aga mesh mo-waffara mat-3alma  placeholder: true  w lazm tet-3awwad
   2abl el launch. Mafesh 7aga hena moxtara3a w met-di3 ka enaha 7a2i2iya.
   ========================================================================== */

/* ---------------------------------------------------------------- COMPANY */
const COMPANY = {
  name: 'WAHJ',
  nameAr: 'وَهْج',
  /* "wahj" ma3naha glow / radiance. El profile by-estakhdom التوهج
     (brilliance) 3amd ka brand thread — mat-sabha fel site copy. */
  tagline: 'We Create Visuals That Leave a Mark.',

  intro:
    'A creative studio specializing in video editing, motion graphics, 3D visuals, 3D modeling and event design.',

  /* — men el company profile, "Who we are" — et-3adet lel web, el facts salima — */
  whoWeAre: [
    'WAHJ is a creative studio and marketing agency based in Dubai, working with businesses and entrepreneurs everywhere — not limited to any one region.',
    'We build tailored, comprehensive strategies — combining creative production, effective use of social media, precise market analysis and purposeful digital advertising.',
    'Our team is made up of specialists who work collaboratively to meet our clients’ aspirations and strengthen their position in the market. We hold to the highest standards of quality and innovation, and we pursue التوهج — real brilliance — in every project we take on.'
  ],

  vision: {
    title: 'Our Vision',
    titleAr: 'رؤيتنا',
    body: [
      'To be the primary and trusted partner for businesses and entrepreneurs everywhere — empowering our clients and helping them achieve their successes through the latest and best solutions in digital marketing.',
      'We work toward brilliance and innovation in every service we offer, built on a deep understanding of market needs and future aspirations, and delivered as distinctive strategies that meet those needs effectively.'
    ]
  },

  mission: {
    title: 'Our Mission',
    titleAr: 'مهمتنا',
    body: [
      'To provide distinguished digital marketing solutions that enhance the successes and market position of our clients.',
      'We are committed to innovative, effective strategies that meet client needs and achieve their objectives — delivered by a specialized team dedicated to the highest standards of quality and excellence, and to sustained support through uniqueness and innovation in every service we provide.'
    ]
  },

  goals: {
    title: 'Our Goals',
    titleAr: 'أهدافنا',
    items: [
      'Provide innovative and effective digital marketing solutions that meet the aspirations and needs of our clients.',
      'Enhance our clients’ market position and achieve their successes through tailored, integrated strategies.',
      'Develop and enhance client performance with precise analytics and the latest technologies and tools in digital marketing.',
      'Build strong, long-term relationships with our clients, working toward mutual and sustainable success.',
      'Constantly strive for excellence and innovation across every aspect of our services.'
    ]
  },

  /* MESH MO-WAFFARA fel company profile — et-3awwad 2abl el launch. */
  contact: {
    placeholder: true,
    email: '',
    phone: '',
    address: '',
    city: 'Dubai, United Arab Emirates', /* WAHJ 2alha */
    social: [
      { label: 'Instagram', handle: '', url: '' },
      { label: 'Behance',   handle: '', url: '' },
      { label: 'LinkedIn',  handle: '', url: '' },
      { label: 'X',         handle: '', url: '' }
    ]
  }
};

/* --------------------------------------------------------------- SERVICES */
/* `visual` by-ekhttar anh cinematic composition el visual system hay-render-aha.
   `media` fadya le7ad lamma real WAHJ footage/stills tet-waffar. */
const SERVICES = [
  {
    id: 'video-editing',
    num: '01',
    group: 'Creative Production',
    title: 'Video Editing',
    titleLines: ['VIDEO', 'EDITING'],
    short: 'Cinematic editing that transforms raw footage into powerful stories.',
    lede: 'Story first. We cut for rhythm, tension and clarity — then finish with grade and sound so the film lands the way it was meant to.',
    visual: 'film',
    capabilities: [
      'Commercial Films', 'Brand Films', 'Social Content',
      'Promotional Videos', 'Cinematic Editing', 'Post Production'
    ],
    media: { hero: '', reel: '' }
  },
  {
    id: 'motion-graphics',
    num: '02',
    group: 'Creative Production',
    title: 'Motion Graphics',
    titleLines: ['MOTION', 'GRAPHICS'],
    short: 'Engaging motion that explains, inspires and captures attention.',
    lede: 'Design that moves with intent — typography, systems and graphic language built to carry a message, not decorate it.',
    visual: 'motion',
    capabilities: [
      'Animated Typography', 'Brand Motion', 'Social Motion',
      'Promotional Animation', 'Visual Systems', 'Digital Motion Content'
    ],
    media: { hero: '', reel: '' }
  },
  {
    id: '3d-visuals',
    num: '03',
    group: 'Creative Production',
    title: '3D Visuals',
    titleLines: ['3D', 'VISUALS'],
    short: 'Photorealistic 3D visuals that showcase ideas before they exist.',
    lede: 'Light, material and camera treated the way a film crew would treat them — so a render reads as a photograph, not a render.',
    visual: 'cgi',
    capabilities: [
      'CGI', 'Product Visualization', 'Architectural Visualization',
      'Environments', 'Cinematic 3D', 'Concept Visualization'
    ],
    media: { hero: '', reel: '' }
  },
  {
    id: '3d-modeling',
    num: '04',
    group: 'Creative Production',
    title: '3D Modeling',
    titleLines: ['3D', 'MODELING'],
    short: 'High-quality 3D models built with precision and purpose.',
    lede: 'Clean topology, accurate proportion, production-ready assets — modelled to survive close-up and to be re-used across every deliverable.',
    visual: 'model',
    capabilities: [
      'Products', 'Objects', 'Environments', 'Architecture', 'Custom Models'
    ],
    stages: ['Wireframe', 'Model', 'Material', 'Final Render'],
    media: { hero: '', reel: '' }
  },
  {
    id: 'events',
    num: '05',
    group: 'Experiences',
    title: 'Event Design & Production',
    titleLines: ['EVENT', 'DESIGN'],
    short: 'Events designed as complete visual experiences, concept to floor.',
    lede: 'An event is a brand in three dimensions. We take it from concept and creative direction through identity, environment and production.',
    visual: 'stage',
    capabilities: [
      'Event Concept', 'Creative Direction', 'Visual Identity',
      'Stage Design', 'Environments', 'Screen Content', 'Production'
    ],
    pillars: [
      { k: 'Concept',           d: 'The idea the whole event hangs on.' },
      { k: 'Creative Direction',d: 'Tone, language and visual decisions, held consistent.' },
      { k: 'Visual Identity',   d: 'A system that works on a badge and on a 40m screen.' },
      { k: 'Environment',       d: 'Stage, space, flow and how a room feels to walk into.' },
      { k: 'Production',        d: 'Built, installed and running on the day.' }
    ],
    media: { hero: '', reel: '' }
  },
  {
    id: 'booths',
    num: '06',
    group: 'Experiences',
    title: 'Booths & Exhibition Experiences',
    titleLines: ['BOOTHS &', 'EXHIBITION EXPERIENCES'],
    short: 'Exhibition environments and branded installations built to be walked into.',
    lede: 'We design the booth as an experience — visualized in 3D first, then produced and installed as the thing people actually stand in.',
    visual: 'booth',
    capabilities: [
      'Exhibition Booths', 'Brand Booths', 'Custom Installations',
      'Exhibition Environments', '3D Booth Concepts', 'Branded Experiences'
    ],
    media: { hero: '', reel: '' }
  },
  {
    id: 'real-estate',
    num: '07',
    group: 'Real Estate',
    title: 'Real Estate Visuals',
    titleLines: ['REAL ESTATE', 'VISUALS'],
    short: 'Cinematic films that present an entire development.',
    lede: 'Compounds, towers, masterplans and amenities — presented as one cinematic piece a buyer can understand in ninety seconds.',
    visual: 'architecture',
    capabilities: [
      'Compounds & Developments', 'Residential Projects', 'Buildings',
      'Landscapes', 'Amenities', 'Masterplans', 'Facilities'
    ],
    coverage: [
      'Aerial footage', 'Compound overview', 'Walkthroughs',
      'Architectural visualization', 'Amenities', 'Lifestyle visuals'
    ],
    media: { hero: '', reel: '' }
  }
];

/* Capabilities a3am mat-2alha el company profile. Mat-lista, mesh mat-raboota
   le dedicated pages, le2an el profile by-waffar description bas. */
const CAPABILITIES = [
  { title: 'Social Media Management', desc: 'Advanced strategies to manage and enhance your presence on major social platforms.' },
  { title: 'Content Marketing',       desc: 'Engaging, distinctive content that attracts and encourages interaction with the target audience.' },
  { title: 'Digital Advertising',     desc: 'Data analysis and targeted advertising built to achieve maximum results.' },
  { title: 'Brand Consultation',      desc: 'Tailored consultation to elevate brand presence and strengthen its digital footprint.' },
  { title: 'Branding',                desc: 'Identity and brand systems.' },
  { title: 'Media Production',        desc: 'End-to-end production capability.' },
  { title: 'Web Development',         desc: 'Digital products and websites.' }
];

/* ------------------------------------------------------------- NAVIGATION */
const NAV = [
  { label: 'Home',     href: '#/' },
  { label: 'Work',     href: '#/work' },
  { label: 'Services', href: '#/services', mega: true },
  { label: 'About',    href: '#/about' },
  { label: 'Process',  href: '#/process' },
  { label: 'Contact',  href: '#/contact' }
];

const MEGA = [
  {
    group: 'Creative Production',
    items: ['video-editing', 'motion-graphics', '3d-visuals', '3d-modeling']
  },
  {
    group: 'Experiences',
    items: ['events', 'booths']
  },
  {
    group: 'Real Estate',
    items: ['real-estate']
  }
];

/* ---------------------------------------------------------------- CLIENTS */
/* Et-2okked men WAHJ enaha real clients, m3a logo artwork mo-waffar.
   `logoKey` by-dawwar 3ala el monochrome logo fel logos.js (et-generated men
   el files elly et-waffaret be tools/make-logos.py). El client elly ma 3andosh
   logoKey by-raga3 lel esm beta3o mat-boos fel type, fa el strip omr ma bu-zr
   lamma wa7da na2esa. */
const CLIENTS = [
  { name: 'stc',                           nameAr: '',                  logoKey: 'stc' },
  { name: 'Qiddiya',                       nameAr: 'القدية',            logoKey: 'qiddiya' },
  { name: 'AlUla',                         nameAr: 'العُلا',            logoKey: 'alula' },
  { name: 'QNB',                           nameAr: '',                  logoKey: 'qnb' },
  { name: 'Nissan',                        nameAr: '',                  logoKey: 'nissan' },
  { name: 'Orange',                        nameAr: '',                  logoKey: 'orange' },
  { name: 'talabat',                       nameAr: '',                  logoKey: 'talabat' },
  { name: 'Lattafa',                       nameAr: 'لطافة',             logoKey: 'lattafa' },
  { name: 'Qandil Masr',                   nameAr: 'قنديل مصر',         logoKey: 'qandil-masr' },
  { name: 'Maa AlThahab',                  nameAr: 'ماء الذهب',         logoKey: 'maa-althahab' },
  { name: 'Egypt International Boat Show', nameAr: '',                  logoKey: 'egypt-boat-show' },
  { name: 'Auto',                          nameAr: '',                  logoKey: 'auto' },
  { name: 'Client mark',                   nameAr: '',                  logoKey: 'mark-4' },
  { name: 'Saudi Tourism Authority',       nameAr: 'الهيئة السعودية للسياحة', logoKey: 'saudi-tourism' },
  { name: 'Stoon',                         nameAr: '',                  logoKey: 'stoon' },
  { name: 'Esports World Cup Foundation',  nameAr: '',                  logoKey: 'ewc-foundation' },
  /* Et-waffar 2abl keda ka client; mafish logo file et-wafar lesa — by-ban ka type. */
  { name: 'Dr. Sulaiman Al Habib',         nameAr: 'د. سليمان الحبيب',  logoKey: '' }
];

/* --------------------------------------------------------------- PROJECTS */
/* PLACEHOLDER PROJECT SET.
   Esam el clients real WAHJ clients (et-2okked). El titles, el descriptions,
   el senin w el media placeholders — kol field taht mat-samam 3ashan
   tet-3awwad bel real case study. `media` fadya => el cinematic
   visual system by-render composition mahalaha. */
const PROJECTS = [
  {
    id: 'project-001',
    slug: 'stc-brand-film',
    title: 'Brand Film',
    client: 'stc',
    category: 'Video Editing',
    service: 'video-editing',
    year: '',                       /* placeholder */
    featured: true,
    span: 'lg',
    ratio: '16/10',
    layout: 'video',                /* video | gallery | wide | portrait */
    visual: 'film',
    description: 'PLACEHOLDER — a brand film cut for rhythm and scale. Replace with the real project write-up.',
    services: ['Video Editing', 'Color Grading', 'Sound Design'],
    tags: ['Brand Film', 'Post Production'],
    thumbnail: '', heroMedia: '', video: '', gallery: [],
    placeholder: true
  },
  {
    id: 'project-002',
    slug: 'qiddiya-product-launch',
    title: 'Product Launch',
    client: 'Qiddiya',
    category: 'Motion Graphics',
    service: 'motion-graphics',
    year: '',
    featured: true,
    span: 'md',
    ratio: '4/3',
    layout: 'gallery',
    visual: 'motion',
    description: 'PLACEHOLDER — a launch motion system across screen and social. Replace with the real project write-up.',
    services: ['Motion Graphics', 'Art Direction', 'Animated Typography'],
    tags: ['Launch', 'Motion System'],
    thumbnail: '', heroMedia: '', video: '', gallery: [],
    placeholder: true
  },
  {
    id: 'project-003',
    slug: 'alula-event',
    title: 'Event Experience',
    client: 'AlUla',
    category: 'Events',
    service: 'events',
    year: '',
    featured: false,
    span: 'sm',
    ratio: '1/1',
    layout: 'wide',
    visual: 'stage',
    description: 'PLACEHOLDER — event concept, environment and on-site visual experience. Replace with the real project write-up.',
    services: ['Event Design', 'Stage Design', 'Screen Content'],
    tags: ['Event', 'Environment'],
    thumbnail: '', heroMedia: '', video: '', gallery: [],
    placeholder: true
  },
  {
    id: 'project-004',
    slug: 'saudia-3d-visuals',
    title: '3D Visual Campaign',
    client: 'SAUDIA',
    category: '3D Visuals',
    service: '3d-visuals',
    year: '',
    featured: false,
    span: 'sm',
    ratio: '1/1',
    layout: 'gallery',
    visual: 'cgi',
    description: 'PLACEHOLDER — CGI campaign visuals built for print and screen. Replace with the real project write-up.',
    services: ['3D Visuals', 'CGI', 'Lighting'],
    tags: ['CGI', 'Campaign'],
    thumbnail: '', heroMedia: '', video: '', gallery: [],
    placeholder: true
  },
  {
    id: 'project-005',
    slug: 'dr-sulaiman-al-habib-3d-modeling',
    title: '3D Modeling',
    client: 'Dr. Sulaiman Al Habib',
    category: '3D Modeling',
    service: '3d-modeling',
    year: '',
    featured: false,
    span: 'sm',
    ratio: '1/1',
    layout: 'gallery',
    visual: 'model',
    description: 'PLACEHOLDER — production-ready models built for reuse across deliverables. Replace with the real project write-up.',
    services: ['3D Modeling', 'Texturing', 'Rendering'],
    tags: ['Modeling', 'Product'],
    thumbnail: '', heroMedia: '', video: '', gallery: [],
    placeholder: true
  },
  {
    id: 'project-006',
    slug: 'exhibition-booth-concept',
    title: 'Exhibition Booth',
    client: '',                     /* placeholder — el client mesh mo-waffar */
    category: 'Booths',
    service: 'booths',
    year: '',
    featured: false,
    span: 'md',
    ratio: '4/3',
    layout: 'compare',              /* moqarana concept → reality */
    visual: 'booth',
    description: 'PLACEHOLDER — booth concept visualized in 3D, then produced and installed. Replace with the real project write-up.',
    services: ['Booth Design', '3D Visualization', 'Production'],
    tags: ['Exhibition', 'Installation'],
    thumbnail: '', heroMedia: '', video: '', gallery: [],
    compare: { conceptLabel: 'Concept', realityLabel: 'Reality', concept: '', reality: '' },
    placeholder: true
  },
  {
    id: 'project-007',
    slug: 'residential-development-film',
    title: 'Development Film',
    client: '',
    category: 'Real Estate',
    service: 'real-estate',
    year: '',
    featured: true,
    span: 'md',
    ratio: '16/10',
    layout: 'video',
    visual: 'architecture',
    description: 'PLACEHOLDER — a full development presented as one cinematic piece. Replace with the real project write-up.',
    services: ['Real Estate Visuals', 'Aerial', 'Architectural Visualization'],
    tags: ['Real Estate', 'Cinematic'],
    thumbnail: '', heroMedia: '', video: '', gallery: [],
    placeholder: true
  },
  {
    id: 'project-008',
    slug: 'social-motion-series',
    title: 'Social Motion Series',
    client: '',
    category: 'Motion Graphics',
    service: 'motion-graphics',
    year: '',
    featured: false,
    span: 'sm',
    ratio: '3/4',
    layout: 'portrait',
    visual: 'motion',
    description: 'PLACEHOLDER — a vertical motion series built as a repeatable system. Replace with the real project write-up.',
    services: ['Motion Graphics', 'Social Content'],
    tags: ['Social', 'Vertical'],
    thumbnail: '', heroMedia: '', video: '', gallery: [],
    placeholder: true
  }
];

const CATEGORIES = [
  'All', 'Video Editing', 'Motion Graphics', '3D Visuals',
  '3D Modeling', 'Events', 'Booths', 'Real Estate'
];

/* ---------------------------------------------------------------- PROCESS */
const PROCESS = [
  { num: '01', title: 'Discover', desc: 'We listen, research and understand your vision and goals.',
    detail: 'Brief, context, audience and constraints — before anything is designed.' },
  { num: '02', title: 'Plan',     desc: 'We craft the right strategy and creative direction.',
    detail: 'Direction, scope and the visual language the whole project will hold to.' },
  { num: '03', title: 'Create',   desc: 'We bring ideas to life with precision and creativity.',
    detail: 'Production and post — shot, built, modelled, animated, graded.' },
  { num: '04', title: 'Deliver',  desc: 'We deliver high-quality results that make an impact.',
    detail: 'Formatted for every platform it needs to live on, and handed over clean.' }
];

/* ------------------------------------------------------------------- TEAM */
/* MESH MO-WAFFARA. Mafesh esam, waza2ef wala sowar et-waffaret fel materials
   beta3et el shereka — mafesh 7aga moxtara3a hena. Et-3awwad be real team members. */
const TEAM = { placeholder: true, members: [] };

/* ----------------------------------------------------------- TESTIMONIALS */
/* MESH MO-WAFFARA. Placeholders bas — 3amd MESH mat-nisba le stc,
   SAUDIA, Qiddiya, AlUla wala Dr. Sulaiman Al Habib. Omr ma te-di3 quote
   moxtara3 ka kalam real client. */
const TESTIMONIALS = { placeholder: true, items: [] };

if (typeof window !== 'undefined') {
  window.WAHJ_DATA = {
    COMPANY, SERVICES, CAPABILITIES, NAV, MEGA, CLIENTS,
    PROJECTS, CATEGORIES, PROCESS, TEAM, TESTIMONIALS
  };
}
