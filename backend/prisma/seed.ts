/**
 * seed.ts
 *
 * Populates all 11 core LJ University schools/departments, all 50 academic programs,
 * exactly 15 distinct students per program (750 total students) with realistic grade
 * distributions across 5 academic tiers, published regulations, and Gradebook marks.
 */
import fs from 'node:fs'
import path from 'node:path'
import { prisma } from '../src/config/prisma'
import { logger } from '../src/utils/logger'
import { hashPassword } from '../src/utils/password'

const DEMO_PASSWORD = 'Demo@1234'

// ============================================================================
// 1. Structure Definitions (11 Schools, 50 Programs)
// ============================================================================

interface ProgramDef {
  name: string
  code: string
  years: number
  subjects: { code: string; name: string; credits: number }[]
}

interface DepartmentDef {
  name: string
  code: string
  programs: ProgramDef[]
}

const LJ_DEPARTMENTS: DepartmentDef[] = [
  {
    name: 'School of Computer Applications & IT (LJICA)',
    code: 'LJICA',
    programs: [
      {
        name: 'Bachelor of Computer Applications',
        code: 'BCA',
        years: 3,
        subjects: [
          { code: 'BCA101', name: 'Programming in C', credits: 4 },
          { code: 'BCA102', name: 'Web Development Fundamentals', credits: 4 },
          { code: 'BCA103', name: 'Database Management Systems', credits: 4 },
          { code: 'BCA104', name: 'Computer Organization & Architecture', credits: 4 },
        ],
      },
      {
        name: 'B.Sc. Information Technology',
        code: 'BSCIT',
        years: 3,
        subjects: [
          { code: 'BIT101', name: 'Python Programming', credits: 4 },
          { code: 'BIT102', name: 'Data Communications', credits: 4 },
          { code: 'BIT103', name: 'Operating Systems', credits: 4 },
          { code: 'BIT104', name: 'Object Oriented Concepts', credits: 4 },
        ],
      },
      {
        name: 'Master of Computer Applications',
        code: 'MCA',
        years: 2,
        subjects: [
          { code: 'MCA101', name: 'Advanced Data Structures & Algorithms', credits: 4 },
          { code: 'MCA102', name: 'Cloud Computing & DevOps', credits: 4 },
          { code: 'MCA103', name: 'Enterprise Java & Spring Boot', credits: 4 },
          { code: 'MCA104', name: 'Deep Learning & Neural Networks', credits: 4 },
        ],
      },
      {
        name: 'M.Sc. Information Technology',
        code: 'MSCIT',
        years: 2,
        subjects: [
          { code: 'MIT101', name: 'Distributed Systems', credits: 4 },
          { code: 'MIT102', name: 'Big Data Analytics', credits: 4 },
          { code: 'MIT103', name: 'Full-Stack Web Architectures', credits: 4 },
          { code: 'MIT104', name: 'Machine Learning Foundations', credits: 4 },
        ],
      },
      {
        name: 'M.Sc. IT (Cyber Security)',
        code: 'MSCITCS',
        years: 2,
        subjects: [
          { code: 'SEC101', name: 'Network Security & Cryptography', credits: 4 },
          { code: 'SEC102', name: 'Ethical Hacking & Penetration Testing', credits: 4 },
          { code: 'SEC103', name: 'Cyber Forensics & Incident Response', credits: 4 },
          { code: 'SEC104', name: 'Application Security & DevSecOps', credits: 4 },
        ],
      },
      {
        name: '5-Year Integrated MCA',
        code: 'IMCA',
        years: 5,
        subjects: [
          { code: 'IMC101', name: 'Foundations of Computing', credits: 4 },
          { code: 'IMC102', name: 'Discrete Mathematics', credits: 4 },
          { code: 'IMC103', name: 'Software Engineering Methodologies', credits: 4 },
          { code: 'IMC104', name: 'Computer Networks', credits: 4 },
        ],
      },
      {
        name: '5-Year Integrated M.Sc. IT',
        code: 'IMSCIT',
        years: 5,
        subjects: [
          { code: 'IMI101', name: 'Algorithms & Problem Solving', credits: 4 },
          { code: 'IMI102', name: 'Modern Database Architectures', credits: 4 },
          { code: 'IMI103', name: 'Internet of Things (IoT)', credits: 4 },
          { code: 'IMI104', name: 'Information Security Essentials', credits: 4 },
        ],
      },
    ],
  },
  {
    name: 'School of Engineering & Technology (LJIET & Polytechnic)',
    code: 'LJIET',
    programs: [
      {
        name: 'B.Tech Computer Engineering',
        code: 'BTCE',
        years: 4,
        subjects: [
          { code: 'CE101', name: 'Data Structures & Algorithms', credits: 4 },
          { code: 'CE102', name: 'Object Oriented Programming in Java', credits: 4 },
          { code: 'CE103', name: 'Operating Systems Principles', credits: 4 },
          { code: 'CE104', name: 'Discrete Mathematics & Graph Theory', credits: 4 },
        ],
      },
      {
        name: 'B.Tech Information Technology',
        code: 'BTIT',
        years: 4,
        subjects: [
          { code: 'IT101', name: 'Design and Analysis of Algorithms', credits: 4 },
          { code: 'IT102', name: 'Database Management Systems', credits: 4 },
          { code: 'IT103', name: 'Computer Networks', credits: 4 },
          { code: 'IT104', name: 'Web Technology & Frameworks', credits: 4 },
        ],
      },
      {
        name: 'B.Tech AI & Machine Learning',
        code: 'BTAIML',
        years: 4,
        subjects: [
          { code: 'AIM101', name: 'Foundations of Artificial Intelligence', credits: 4 },
          { code: 'AIM102', name: 'Applied Machine Learning', credits: 4 },
          { code: 'AIM103', name: 'Probability & Statistics for AI', credits: 4 },
          { code: 'AIM104', name: 'Computer Vision & Pattern Recognition', credits: 4 },
        ],
      },
      {
        name: 'B.Tech AI & Data Science',
        code: 'BTAIDS',
        years: 4,
        subjects: [
          { code: 'ADS101', name: 'Data Mining & Data Warehousing', credits: 4 },
          { code: 'ADS102', name: 'Big Data Processing Frameworks', credits: 4 },
          { code: 'ADS103', name: 'Predictive Modeling & Analytics', credits: 4 },
          { code: 'ADS104', name: 'Data Visualization Techniques', credits: 4 },
        ],
      },
      {
        name: 'B.Tech Robotics & AI',
        code: 'BTRAI',
        years: 4,
        subjects: [
          { code: 'RAI101', name: 'Robotics Kinematics & Dynamics', credits: 4 },
          { code: 'RAI102', name: 'Sensors, Actuators & Microcontrollers', credits: 4 },
          { code: 'RAI103', name: 'Autonomous Systems & Navigation', credits: 4 },
          { code: 'RAI104', name: 'Embedded Machine Learning', credits: 4 },
        ],
      },
      {
        name: 'B.Tech Computer Science & Design',
        code: 'BTCSD',
        years: 4,
        subjects: [
          { code: 'CSD101', name: 'UI/UX Design Systems', credits: 4 },
          { code: 'CSD102', name: 'Interactive Web & Mobile Computing', credits: 4 },
          { code: 'CSD103', name: 'Computer Graphics & Animation', credits: 4 },
          { code: 'CSD104', name: 'Human-Computer Interaction', credits: 4 },
        ],
      },
      {
        name: 'B.Tech Electronics & Communication',
        code: 'BTEC',
        years: 4,
        subjects: [
          { code: 'EC101', name: 'Digital Logic & Circuit Design', credits: 4 },
          { code: 'EC102', name: 'Analog Electronic Circuits', credits: 4 },
          { code: 'EC103', name: 'Signals, Systems & DSP', credits: 4 },
          { code: 'EC104', name: 'Electromagnetic Field Theory', credits: 4 },
        ],
      },
      {
        name: 'B.Tech Mechanical Engineering',
        code: 'BTMECH',
        years: 4,
        subjects: [
          { code: 'ME101', name: 'Engineering Thermodynamics', credits: 4 },
          { code: 'ME102', name: 'Fluid Mechanics & Hydraulic Machines', credits: 4 },
          { code: 'ME103', name: 'Theory of Machines & Mechanisms', credits: 4 },
          { code: 'ME104', name: 'Manufacturing Technology & CNC', credits: 4 },
        ],
      },
      {
        name: 'B.Tech Civil Engineering',
        code: 'BTCIV',
        years: 4,
        subjects: [
          { code: 'CV101', name: 'Structural Analysis & Design', credits: 4 },
          { code: 'CV102', name: 'Concrete Technology & Building Materials', credits: 4 },
          { code: 'CV103', name: 'Geotechnical & Foundation Engineering', credits: 4 },
          { code: 'CV104', name: 'Surveying & Transportation Engineering', credits: 4 },
        ],
      },
      {
        name: 'B.Tech Chemical Engineering',
        code: 'BTCHEM',
        years: 4,
        subjects: [
          { code: 'CH101', name: 'Chemical Process Calculations', credits: 4 },
          { code: 'CH102', name: 'Heat & Mass Transfer Operations', credits: 4 },
          { code: 'CH103', name: 'Chemical Reaction Engineering', credits: 4 },
          { code: 'CH104', name: 'Process Dynamics & Instrumentation', credits: 4 },
        ],
      },
      {
        name: 'Diploma Computer Engineering',
        code: 'DIPCE',
        years: 3,
        subjects: [
          { code: 'DCE101', name: 'Basics of Computer Hardware & Networks', credits: 4 },
          { code: 'DCE102', name: 'C and C++ Programming', credits: 4 },
          { code: 'DCE103', name: 'Relational Database Concepts', credits: 4 },
          { code: 'DCE104', name: 'Web Designing Workshop', credits: 4 },
        ],
      },
      {
        name: 'Diploma Information Technology',
        code: 'DIPIT',
        years: 3,
        subjects: [
          { code: 'DIT101', name: 'Introduction to Operating Systems', credits: 4 },
          { code: 'DIT102', name: 'Java Programming Essentials', credits: 4 },
          { code: 'DIT103', name: 'Database Applications', credits: 4 },
          { code: 'DIT104', name: 'Cyber Safety & Ethical Practices', credits: 4 },
        ],
      },
      {
        name: 'M.Tech Computer Engineering',
        code: 'MTCE',
        years: 2,
        subjects: [
          { code: 'MCE101', name: 'High Performance Computing', credits: 4 },
          { code: 'MCE102', name: 'Advanced Network Architectures', credits: 4 },
          { code: 'MCE103', name: 'Cloud Infrastructure Security', credits: 4 },
          { code: 'MCE104', name: 'Research Methodology & Technical Writing', credits: 4 },
        ],
      },
      {
        name: 'M.Tech Structural Engineering',
        code: 'MTSE',
        years: 2,
        subjects: [
          { code: 'MSE101', name: 'Advanced Structural Dynamics', credits: 4 },
          { code: 'MSE102', name: 'Earthquake Resistant Building Design', credits: 4 },
          { code: 'MSE103', name: 'Finite Element Analysis', credits: 4 },
          { code: 'MSE104', name: 'Advanced Concrete & Steel Structures', credits: 4 },
        ],
      },
    ],
  },
  {
    name: 'School of Management (LJIMS)',
    code: 'LJIMS',
    programs: [
      {
        name: 'Bachelor of Business Administration',
        code: 'BBA',
        years: 3,
        subjects: [
          { code: 'BBA101', name: 'Principles of Management', credits: 4 },
          { code: 'BBA102', name: 'Financial Accounting & Costing', credits: 4 },
          { code: 'BBA103', name: 'Business Economics', credits: 4 },
          { code: 'BBA104', name: 'Marketing Management Essentials', credits: 4 },
        ],
      },
      {
        name: 'BBA Sports Management',
        code: 'BBASM',
        years: 3,
        subjects: [
          { code: 'BSM101', name: 'Introduction to Sports Industry', credits: 4 },
          { code: 'BSM102', name: 'Sports Marketing & Sponsorships', credits: 4 },
          { code: 'BSM103', name: 'Athlete Management & Sports Law', credits: 4 },
          { code: 'BSM104', name: 'Sports Facility & Event Operations', credits: 4 },
        ],
      },
      {
        name: 'BBA Event Management',
        code: 'BBAEM',
        years: 3,
        subjects: [
          { code: 'BEM101', name: 'Event Planning & Concept Design', credits: 4 },
          { code: 'BEM102', name: 'Event Production & Logistics', credits: 4 },
          { code: 'BEM103', name: 'Public Relations & Corporate Events', credits: 4 },
          { code: 'BEM104', name: 'Financial Planning for Events', credits: 4 },
        ],
      },
      {
        name: 'Master of Business Administration',
        code: 'MBA',
        years: 2,
        subjects: [
          { code: 'MBA101', name: 'Strategic Leadership & Corporate Governance', credits: 4 },
          { code: 'MBA102', name: 'Financial Markets & Investment Analysis', credits: 4 },
          { code: 'MBA103', name: 'Consumer Behavior & Brand Strategy', credits: 4 },
          { code: 'MBA104', name: 'Business Analytics & Decision Sciences', credits: 4 },
        ],
      },
      {
        name: '5-Year Integrated MBA',
        code: 'IMBA',
        years: 5,
        subjects: [
          { code: 'IMB101', name: 'Foundations of Organizational Studies', credits: 4 },
          { code: 'IMB102', name: 'Managerial Accounting', credits: 4 },
          { code: 'IMB103', name: 'Microeconomics for Executives', credits: 4 },
          { code: 'IMB104', name: 'Business Communication & Negotiation', credits: 4 },
        ],
      },
    ],
  },
  {
    name: 'School of Applied Sciences (LJSAS)',
    code: 'LJSAS',
    programs: [
      {
        name: 'B.Sc. Biotechnology',
        code: 'BSCBIO',
        years: 3,
        subjects: [
          { code: 'BIO101', name: 'Cell Biology & Genetics', credits: 4 },
          { code: 'BIO102', name: 'Biochemistry & Molecular Biology', credits: 4 },
          { code: 'BIO103', name: 'Microbiology & Immunology', credits: 4 },
          { code: 'BIO104', name: 'Bioinstrumentation & Techniques', credits: 4 },
        ],
      },
      {
        name: 'B.Sc. Microbiology',
        code: 'BSCMICRO',
        years: 3,
        subjects: [
          { code: 'MIC101', name: 'General Microbiology & Microbial Diversity', credits: 4 },
          { code: 'MIC102', name: 'Microbial Physiology & Metabolism', credits: 4 },
          { code: 'MIC103', name: 'Environmental & Agricultural Microbiology', credits: 4 },
          { code: 'MIC104', name: 'Food & Dairy Microbiology', credits: 4 },
        ],
      },
      {
        name: 'B.Sc. Chemistry',
        code: 'BSCCHEM',
        years: 3,
        subjects: [
          { code: 'CHM101', name: 'Inorganic Chemistry Principles', credits: 4 },
          { code: 'CHM102', name: 'Organic Reaction Mechanisms', credits: 4 },
          { code: 'CHM103', name: 'Physical Chemistry & Thermodynamics', credits: 4 },
          { code: 'CHM104', name: 'Analytical Chemistry Lab', credits: 4 },
        ],
      },
      {
        name: 'M.Sc. Biotechnology',
        code: 'MSCBIO',
        years: 2,
        subjects: [
          { code: 'MBIO101', name: 'Recombinant DNA Technology', credits: 4 },
          { code: 'MBIO102', name: 'Fermentation & Bioprocess Engineering', credits: 4 },
          { code: 'MBIO103', name: 'Genomics & Proteomics', credits: 4 },
          { code: 'MBIO104', name: 'Bioethics, Biosafety & IPR', credits: 4 },
        ],
      },
      {
        name: 'M.Sc. Microbiology',
        code: 'MSCMICRO',
        years: 2,
        subjects: [
          { code: 'MMIC101', name: 'Advanced Microbial Genetics', credits: 4 },
          { code: 'MMIC102', name: 'Medical Microbiology & Virology', credits: 4 },
          { code: 'MMIC103', name: 'Industrial Microbiology & Bioproducts', credits: 4 },
          { code: 'MMIC104', name: 'Pharmaceutical Microbiology', credits: 4 },
        ],
      },
      {
        name: 'M.Sc. Chemistry',
        code: 'MSCCHEM',
        years: 2,
        subjects: [
          { code: 'MCH101', name: 'Advanced Organic Synthesis', credits: 4 },
          { code: 'MCH102', name: 'Quantum Chemistry & Spectroscopy', credits: 4 },
          { code: 'MCH103', name: 'Coordination & Organometallic Chemistry', credits: 4 },
          { code: 'MCH104', name: 'Polymer & Material Chemistry', credits: 4 },
        ],
      },
    ],
  },
  {
    name: 'School of Commerce & Professional Education',
    code: 'LJCPE',
    programs: [
      {
        name: 'Bachelor of Commerce',
        code: 'BCOM',
        years: 3,
        subjects: [
          { code: 'BCM101', name: 'Corporate Financial Accounting', credits: 4 },
          { code: 'BCM102', name: 'Business Law & Mercantile Legislation', credits: 4 },
          { code: 'BCM103', name: 'Banking Operations & Insurance', credits: 4 },
          { code: 'BCM104', name: 'Direct & Indirect Taxation', credits: 4 },
        ],
      },
      {
        name: 'Integrated Professional Accounting',
        code: 'BCOMPA',
        years: 4,
        subjects: [
          { code: 'IPA101', name: 'Advanced Auditing & Assurance', credits: 4 },
          { code: 'IPA102', name: 'Corporate Financial Reporting (IFRS)', credits: 4 },
          { code: 'IPA103', name: 'Cost & Management Accounting', credits: 4 },
          { code: 'IPA104', name: 'International Taxation Frameworks', credits: 4 },
        ],
      },
    ],
  },
  {
    name: 'School of Pharmacy (LJIP)',
    code: 'LJIP',
    programs: [
      {
        name: 'Bachelor of Pharmacy',
        code: 'BPHARM',
        years: 4,
        subjects: [
          { code: 'BP101', name: 'Human Anatomy & Physiology', credits: 4 },
          { code: 'BP102', name: 'Pharmaceutical Analysis', credits: 4 },
          { code: 'BP103', name: 'Pharmaceutics I', credits: 4 },
          { code: 'BP104', name: 'Pharmaceutical Inorganic Chemistry', credits: 4 },
        ],
      },
      {
        name: 'M.Pharm Pharmaceutics',
        code: 'MPCEUT',
        years: 2,
        subjects: [
          { code: 'MPC101', name: 'Modern Pharmaceutical Analytical Techniques', credits: 4 },
          { code: 'MPC102', name: 'Drug Delivery Systems & Nanotechnology', credits: 4 },
          { code: 'MPC103', name: 'Molecular Pharmaceutics', credits: 4 },
          { code: 'MPC104', name: 'Regulatory Affairs & cGMP Compliance', credits: 4 },
        ],
      },
      {
        name: 'M.Pharm Pharmacology',
        code: 'MPCOL',
        years: 2,
        subjects: [
          { code: 'MPL101', name: 'Advanced Pharmacology & Therapeutics', credits: 4 },
          { code: 'MPL102', name: 'Pharmacological Screening Methods', credits: 4 },
          { code: 'MPL103', name: 'Cellular & Molecular Pharmacology', credits: 4 },
          { code: 'MPL104', name: 'Clinical Research & Pharmacovigilance', credits: 4 },
        ],
      },
      {
        name: 'M.Pharm Quality Assurance',
        code: 'MPQA',
        years: 2,
        subjects: [
          { code: 'MPQ101', name: 'Quality Management Systems (QMS)', credits: 4 },
          { code: 'MPQ102', name: 'Pharmaceutical Validation & Auditing', credits: 4 },
          { code: 'MPQ103', name: 'Hazard Analysis & Risk Management', credits: 4 },
          { code: 'MPQ104', name: 'Analytical Method Validation', credits: 4 },
        ],
      },
    ],
  },
  {
    name: 'School of Architecture & Planning',
    code: 'LJAP',
    programs: [
      {
        name: 'Bachelor of Architecture',
        code: 'BARCH',
        years: 5,
        subjects: [
          { code: 'BAR101', name: 'Architectural Design Studio I', credits: 4 },
          { code: 'BAR102', name: 'Building Construction & Materials I', credits: 4 },
          { code: 'BAR103', name: 'History of World & Indian Architecture', credits: 4 },
          { code: 'BAR104', name: 'Structural Mechanics for Architects', credits: 4 },
        ],
      },
      {
        name: 'Master of Urban Planning',
        code: 'MPLAN',
        years: 2,
        subjects: [
          { code: 'PLN101', name: 'Urban Land Use Planning & Zoning', credits: 4 },
          { code: 'PLN102', name: 'Transportation Systems & Smart Mobility', credits: 4 },
          { code: 'PLN103', name: 'GIS & Spatial Data Analytics', credits: 4 },
          { code: 'PLN104', name: 'Sustainable Urban Infrastructure', credits: 4 },
        ],
      },
    ],
  },
  {
    name: 'School of Design',
    code: 'LJDES',
    programs: [
      {
        name: 'B.Des Visual Communication',
        code: 'BDESVC',
        years: 4,
        subjects: [
          { code: 'DVC101', name: 'Typography & Layout Design', credits: 4 },
          { code: 'DVC102', name: 'Brand Identity & Visual Storytelling', credits: 4 },
          { code: 'DVC103', name: 'Digital Illustration & Media', credits: 4 },
          { code: 'DVC104', name: 'Motion Graphics & Interaction', credits: 4 },
        ],
      },
      {
        name: 'B.Des Product Design',
        code: 'BDESPD',
        years: 4,
        subjects: [
          { code: 'DPD101', name: 'Design Thinking & Human Factors', credits: 4 },
          { code: 'DPD102', name: 'Materials, Prototyping & 3D Modeling', credits: 4 },
          { code: 'DPD103', name: 'Manufacturing Processes for Designers', credits: 4 },
          { code: 'DPD104', name: 'Sustainable Product Innovation', credits: 4 },
        ],
      },
      {
        name: 'B.Des Interior Design',
        code: 'BDESID',
        years: 4,
        subjects: [
          { code: 'DID101', name: 'Spatial Planning & Ergonomics', credits: 4 },
          { code: 'DID102', name: 'Interior Materials, Finishes & Textures', credits: 4 },
          { code: 'DID103', name: 'Lighting, Acoustics & Services', credits: 4 },
          { code: 'DID104', name: 'CAD & 3D Architectural Visualization', credits: 4 },
        ],
      },
    ],
  },
  {
    name: 'School of Law',
    code: 'LJLAW',
    programs: [
      {
        name: '5-Year Integrated BBA LL.B (Hons.)',
        code: 'BBALLB',
        years: 5,
        subjects: [
          { code: 'LLB101', name: 'Constitutional Law of India', credits: 4 },
          { code: 'LLB102', name: 'Law of Contracts & Specific Relief', credits: 4 },
          { code: 'LLB103', name: 'Law of Torts & Consumer Protection', credits: 4 },
          { code: 'LLB104', name: 'Corporate & Commercial Law', credits: 4 },
        ],
      },
      {
        name: 'LL.B (3 Years)',
        code: 'LLB',
        years: 3,
        subjects: [
          { code: 'LAW101', name: 'Jurisprudence & Legal Theory', credits: 4 },
          { code: 'LAW102', name: 'Indian Penal Code & Criminal Law', credits: 4 },
          { code: 'LAW103', name: 'Civil Procedure Code & Limitation', credits: 4 },
          { code: 'LAW104', name: 'Evidence Law & Forensic Science', credits: 4 },
        ],
      },
    ],
  },
  {
    name: 'School of Media & Communications (LJIMC)',
    code: 'LJIMC',
    programs: [
      {
        name: 'BA Media & Mass Communication',
        code: 'BAMMC',
        years: 3,
        subjects: [
          { code: 'MMC101', name: 'Print & Digital Journalism', credits: 4 },
          { code: 'MMC102', name: 'Television & Audio Production', credits: 4 },
          { code: 'MMC103', name: 'Advertising & Brand Communications', credits: 4 },
          { code: 'MMC104', name: 'Media Ethics, Laws & Regulations', credits: 4 },
        ],
      },
      {
        name: 'MA Media & Communication',
        code: 'MAMC',
        years: 2,
        subjects: [
          { code: 'MAC101', name: 'Advanced Communication Theories', credits: 4 },
          { code: 'MAC102', name: 'Digital Media Strategy & Analytics', credits: 4 },
          { code: 'MAC103', name: 'Documentary Filmmaking Workshop', credits: 4 },
          { code: 'MAC104', name: 'Crisis Communication & Public Affairs', credits: 4 },
        ],
      },
    ],
  },
  {
    name: 'School of Healthcare & Physiotherapy',
    code: 'LJHCP',
    programs: [
      {
        name: 'Bachelor of Physiotherapy',
        code: 'BPT',
        years: 4,
        subjects: [
          { code: 'BPT101', name: 'Human Anatomy, Embryology & Histology', credits: 4 },
          { code: 'BPT102', name: 'Human Physiology & Biochemistry', credits: 4 },
          { code: 'BPT103', name: 'Exercise Therapy & Kinesiology', credits: 4 },
          { code: 'BPT104', name: 'Electrotherapy & Biomechanics', credits: 4 },
        ],
      },
      {
        name: 'Master of Physiotherapy (Orthopedics)',
        code: 'MPT',
        years: 2,
        subjects: [
          { code: 'MPT101', name: 'Advanced Musculoskeletal Physiotherapy', credits: 4 },
          { code: 'MPT102', name: 'Sports Rehabilitation & Biomechanics', credits: 4 },
          { code: 'MPT103', name: 'Evidence-Based Practice & Research', credits: 4 },
          { code: 'MPT104', name: 'Clinical Reasoning & Differential Diagnosis', credits: 4 },
        ],
      },
      {
        name: 'B.Sc. Nursing',
        code: 'BSCNURS',
        years: 4,
        subjects: [
          { code: 'NUR101', name: 'Anatomy, Physiology & Microbiology', credits: 4 },
          { code: 'NUR102', name: 'Foundations of Nursing & Clinical Care', credits: 4 },
          { code: 'NUR103', name: 'Medical-Surgical Nursing', credits: 4 },
          { code: 'NUR104', name: 'Pharmacology, Pathology & Genetics', credits: 4 },
        ],
      },
    ],
  },
]

// ============================================================================
// 2. Realistic Names & Grade Distribution Model
// ============================================================================

const FIRST_NAMES = [
  'Aarav', 'Ananya', 'Rohan', 'Priya', 'Rajesh', 'Neha', 'Arjun', 'Ishita',
  'Vikram', 'Pooja', 'Siddharth', 'Sneha', 'Dev', 'Riya', 'Aditya', 'Tanvi',
  'Varun', 'Meera', 'Karan', 'Diya', 'Yash', 'Bhavya', 'Harsh', 'Kruti',
  'Parth', 'Kavya', 'Pranav', 'Jhanvi', 'Kunal', 'Aayushi', 'Tirth', 'Dhruv',
  'Manav', 'Khushi', 'Nikhil', 'Shreya', 'Chirag', 'Hetvi', 'Keval', 'Mansi',
]

const LAST_NAMES = [
  'Patel', 'Shah', 'Sharma', 'Joshi', 'Mehta', 'Verma', 'Iyer', 'Desai',
  'Trivedi', 'Dave', 'Rao', 'Kulkarni', 'Nair', 'Gupta', 'Singh', 'Bhatt',
  'Parekh', 'Choudhary', 'Jha', 'Reddy', 'Pillai', 'Vora', 'Solanki', 'Chauhan',
  'Sheth', 'Gajjar', 'Panchal', 'Doshi', 'Pandya', 'Soni', 'Modi', 'Raval',
]

interface GradeTierConfig {
  cgpa: number
  sgpa: number
  attendance: number
  status: 'active' | 'suspended'
  subScores: { internal: number; mid: number; end: number; grace?: number }[]
}

function getTierConfig(tierIndex: number): GradeTierConfig {
  // Tier 1: Rank 1 - Topper (Dean's Honor Roll)
  if (tierIndex === 0) {
    return {
      cgpa: 9.85,
      sgpa: 9.80,
      attendance: 95,
      status: 'active',
      subScores: [
        { internal: 29, mid: 19, end: 48 }, // 96 -> O
        { internal: 28, mid: 20, end: 47 }, // 95 -> O
        { internal: 29, mid: 19, end: 46 }, // 94 -> O
        { internal: 28, mid: 18, end: 45 }, // 91 -> O
      ],
    }
  }

  // Tier 2: Rank 2-4 - High Achievers
  if (tierIndex >= 1 && tierIndex <= 3) {
    const offsets = [
      { cgpa: 9.25, sgpa: 9.30, end: 43 },
      { cgpa: 8.95, sgpa: 9.00, end: 41 },
      { cgpa: 8.65, sgpa: 8.75, end: 39 },
    ]
    const off = offsets[tierIndex - 1]
    return {
      cgpa: off.cgpa,
      sgpa: off.sgpa,
      attendance: 90,
      status: 'active',
      subScores: [
        { internal: 27, mid: 18, end: off.end },
        { internal: 26, mid: 17, end: off.end - 1 },
        { internal: 25, mid: 17, end: off.end - 2 },
        { internal: 26, mid: 16, end: off.end },
      ],
    }
  }

  // Tier 3: Rank 5-11 - Average Performers
  if (tierIndex >= 4 && tierIndex <= 10) {
    const cgpaStep = 8.10 - (tierIndex - 4) * 0.22
    const baseEnd = 36 - (tierIndex - 4) * 1
    return {
      cgpa: Math.round(cgpaStep * 100) / 100,
      sgpa: Math.round((cgpaStep + 0.1) * 100) / 100,
      attendance: 82,
      status: 'active',
      subScores: [
        { internal: 22, mid: 15, end: baseEnd },
        { internal: 21, mid: 14, end: baseEnd - 1 },
        { internal: 23, mid: 15, end: baseEnd + 1 },
        { internal: 20, mid: 14, end: baseEnd },
      ],
    }
  }

  // Tier 4: Rank 12-13 - Marginal / Borderline with Grace Marks
  if (tierIndex >= 11 && tierIndex <= 12) {
    const is12 = tierIndex === 11
    return {
      cgpa: is12 ? 5.50 : 5.25,
      sgpa: is12 ? 5.45 : 5.20,
      attendance: 76,
      status: 'active',
      subScores: [
        { internal: 15, mid: 10, end: 25 }, // 50 -> B
        { internal: 14, mid: 9, end: 23 },  // 46 -> C
        { internal: 14, mid: 10, end: 21 }, // 45 -> C
        { internal: 12, mid: 8, end: 17, grace: 3 }, // 37 + 3 grace = 40 -> Passed with Grace!
      ],
    }
  }

  // Tier 5: Rank 14-15 - ATKT / Risk Cases
  if (tierIndex === 13) {
    // 1 Backlog
    return {
      cgpa: 4.60,
      sgpa: 4.50,
      attendance: 70,
      status: 'active',
      subScores: [
        { internal: 10, mid: 6, end: 16 }, // 32 -> Failed (Active ATKT)
        { internal: 16, mid: 11, end: 25 }, // 52 -> B
        { internal: 15, mid: 10, end: 24 }, // 49 -> C
        { internal: 14, mid: 10, end: 22 }, // 46 -> C
      ],
    }
  }

  // Rank 15 (tierIndex 14) - 2 Backlogs
  return {
    cgpa: 4.10,
    sgpa: 3.75,
    attendance: 62,
    status: 'suspended',
    subScores: [
      { internal: 9, mid: 5, end: 14 }, // 28 -> Failed (Active ATKT)
      { internal: 10, mid: 6, end: 15 }, // 31 -> Failed (Active ATKT)
      { internal: 15, mid: 10, end: 23 }, // 48 -> C
      { internal: 14, mid: 9, end: 22 },  // 45 -> C
    ],
  }
}

function calculateGrade(marks: number): { grade: string; gradePoints: number } {
  if (marks >= 90) return { grade: 'O', gradePoints: 10 }
  if (marks >= 80) return { grade: 'A+', gradePoints: 9 }
  if (marks >= 70) return { grade: 'A', gradePoints: 8 }
  if (marks >= 60) return { grade: 'B+', gradePoints: 7 }
  if (marks >= 50) return { grade: 'B', gradePoints: 6 }
  if (marks >= 40) return { grade: 'C', gradePoints: 5 }
  return { grade: 'F', gradePoints: 0 }
}

// ============================================================================
// 3. Database Wipe Function (Foreign-Key Safe)
// ============================================================================

async function cleanDatabase() {
  logger.info('Purging existing records in foreign-key safe order...')
  await prisma.simulationBreakdownItem.deleteMany()
  await prisma.simulationResult.deleteMany()
  await prisma.auditLog.deleteMany()
  await prisma.notification.deleteMany()
  await prisma.report.deleteMany()
  await prisma.approvalStep.deleteMany()
  await prisma.regulationVersion.deleteMany()
  await prisma.rule.deleteMany()
  await prisma.regulation.deleteMany()
  await prisma.subject.deleteMany()
  await prisma.semester.deleteMany()
  await prisma.student.deleteMany()
  await prisma.user.deleteMany()
  await prisma.program.deleteMany()
  await prisma.department.deleteMany()
}

// ============================================================================
// 4. Main Seed Execution
// ============================================================================

async function main() {
  const startTime = Date.now()
  logger.info('🚀 Starting Comprehensive LJ University Database Seed...')

  await cleanDatabase()

  const passwordHash = await hashPassword(DEMO_PASSWORD)

  // 1. Create Core University Leadership & Roles
  const superAdmin = await prisma.user.create({
    data: {
      name: 'Aarav Kulkarni',
      email: 'aarav.kulkarni@rulecraft.edu',
      passwordHash,
      role: 'super_admin',
      avatarInitials: 'AK',
    },
  })

  // Also create admin@rulecraft.ai for backward compatibility with testing suites & dev logins
  await prisma.user.create({
    data: {
      name: 'System Administrator',
      email: 'admin@rulecraft.ai',
      passwordHash: await hashPassword('Password123!'),
      role: 'super_admin',
      avatarInitials: 'SA',
    },
  })

  await prisma.user.create({
    data: {
      name: 'Neha Iyer',
      email: 'neha.iyer@rulecraft.edu',
      passwordHash,
      role: 'registrar',
      avatarInitials: 'NI',
    },
  })

  logger.info('✅ Core administrative users created (Super Admin & Registrar)')

  let totalProgramsCreated = 0
  let totalStudentsCreated = 0
  const gradebookMarksAccumulator: Record<string, unknown> = {}

  let globalProgIndex = 0

  for (const deptDef of LJ_DEPARTMENTS) {
    // 2. Create Department
    const dept = await prisma.department.create({
      data: {
        name: deptDef.name,
        code: deptDef.code,
      },
    })

    // Create HOD & Faculty for each department
    const hodUser = await prisma.user.create({
      data: {
        name: `Dr. ${FIRST_NAMES[globalProgIndex % FIRST_NAMES.length]} ${LAST_NAMES[globalProgIndex % LAST_NAMES.length]}`,
        email: `hod.${deptDef.code.toLowerCase()}@ljku.edu.in`,
        passwordHash,
        role: 'hod',
        departmentId: dept.id,
        avatarInitials: deptDef.code.slice(0, 2),
      },
    })

    const facultyUser = await prisma.user.create({
      data: {
        name: `Prof. ${FIRST_NAMES[(globalProgIndex + 3) % FIRST_NAMES.length]} ${LAST_NAMES[(globalProgIndex + 3) % LAST_NAMES.length]}`,
        email: `faculty.${deptDef.code.toLowerCase()}@ljku.edu.in`,
        passwordHash,
        role: 'faculty',
        departmentId: dept.id,
        avatarInitials: deptDef.code.slice(0, 2),
      },
    })

    for (const progDef of deptDef.programs) {
      globalProgIndex++

      // 3. Create Program
      const program = await prisma.program.create({
        data: {
          name: progDef.name,
          code: progDef.code,
          departmentId: dept.id,
          years: progDef.years,
        },
      })
      totalProgramsCreated++

      // 4. Create Active Semester
      const sem = await prisma.semester.create({
        data: {
          name: 'Semester 4',
          programId: program.id,
          year: 2,
          startDate: new Date('2024-01-08'),
          endDate: new Date('2024-05-15'),
        },
      })

      // 5. Create Subjects
      const subjects = []
      for (const sub of progDef.subjects) {
        const s = await prisma.subject.create({
          data: {
            code: sub.code,
            name: sub.name,
            credits: sub.credits,
            semesterId: sem.id,
          },
        })
        await prisma.facultyAllocation.create({
          data: {
            facultyId: facultyUser.id,
            subjectId: s.id,
            division: 'Div A',
          },
        })
        subjects.push(s)
      }

      // 6. Create Published Academic Regulation with active rules
      const reg = await prisma.regulation.create({
        data: {
          name: `${progDef.name} Academic Performance & Examination Regulations 2024`,
          code: `REG-${progDef.code}-2024`,
          version: '1.0',
          status: 'published',
          effectiveDate: new Date('2024-01-01'),
          programId: program.id,
          description: `Governs evaluation standards, attendance criteria, grace marks, and promotion ordinances for ${progDef.name}.`,
          versions: {
            create: [
              {
                version: '1.0',
                changeSummary: 'Official council sign-off and publication.',
                changedById: superAdmin.id,
                changedAt: new Date('2024-01-01'),
              },
            ],
          },
          approvalHistory: {
            create: [
              { step: 'submitted', byId: superAdmin.id, at: new Date('2024-01-01T09:00:00Z') },
              { step: 'reviewed', byId: hodUser.id, at: new Date('2024-01-05T11:00:00Z') },
              { step: 'approved', byId: superAdmin.id, at: new Date('2024-01-10T14:00:00Z') },
              { step: 'published', byId: superAdmin.id, at: new Date('2024-01-15T08:00:00Z') },
            ],
          },
          rules: {
            create: [
              {
                name: 'Minimum 75% Attendance for Examination Eligibility',
                type: 'attendance',
                outcome: 'Eligible to sit for semester examinations',
                active: true,
                conditionTree: { type: 'condition', field: 'attendancePercent', operator: 'gte', value: '75' },
              },
              {
                name: 'Minimum Passing Threshold (40% Marks)',
                type: 'passing',
                outcome: 'Course standing cleared as passed',
                active: true,
                conditionTree: { type: 'condition', field: 'marks', operator: 'gte', value: '40' },
              },
              {
                name: 'Grace Marks Condonation (Up to 5 Marks)',
                type: 'grace_marks',
                outcome: 'Borderline course deficiency cleared with grace',
                active: true,
                conditionTree: { type: 'condition', field: 'shortfallMarks', operator: 'lte', value: '5' },
              },
              {
                name: 'Academic Year Promotion (Max 2 ATKT Backlogs)',
                type: 'promotion',
                outcome: 'Promoted to next academic term with ATKT standing',
                active: true,
                conditionTree: { type: 'condition', field: 'activeBacklogs', operator: 'lte', value: '2' },
              },
            ],
          },
        },
      })

      // 7. Generate Exactly 15 Students per Program
      for (let sIdx = 0; sIdx < 15; sIdx++) {
        const tier = getTierConfig(sIdx)
        const fn = FIRST_NAMES[(globalProgIndex * 5 + sIdx * 3) % FIRST_NAMES.length]
        const ln = LAST_NAMES[(globalProgIndex * 7 + sIdx * 2) % LAST_NAMES.length]
        const studentName = `${fn} ${ln}`
        const studentRoll = `2024${progDef.code}${String(sIdx + 1).padStart(3, '0')}`
        const studentEmail = `${fn.toLowerCase()}.${ln.toLowerCase()}.${progDef.code.toLowerCase()}@ljku.edu.in`

        // Connect user login for the primary student (student 1 of BCA and BTCE)
        let studentUserId: string | undefined = undefined
        if ((progDef.code === 'BCA' || progDef.code === 'BTCE') && sIdx === 0) {
          const sUser = await prisma.user.create({
            data: {
              name: studentName,
              email: studentEmail,
              passwordHash,
              role: 'student',
              avatarInitials: `${fn[0]}${ln[0]}`,
            },
          })
          studentUserId = sUser.id
        }

        const student = await prisma.student.create({
          data: {
            name: studentName,
            email: studentEmail,
            studentId: studentRoll,
            programId: program.id,
            year: 2,
            division: 'Div A',
            status: tier.status,
            gpa: tier.cgpa,
            attendance: tier.attendance,
            enrollDate: new Date('2022-08-15'),
            userId: studentUserId,
          },
        })
        totalStudentsCreated++

        // Save detailed marks in gradebookAccumulator for all subjects
        for (let subIdx = 0; subIdx < subjects.length; subIdx++) {
          const sub = subjects[subIdx]
          const sc = tier.subScores[subIdx] || { internal: 20, mid: 14, end: 32 }
          const totalMarks = sc.internal + sc.mid + sc.end + (sc.grace || 0)
          const { grade, gradePoints } = calculateGrade(totalMarks)
          const status = sc.grace ? 'passed_with_grace' : totalMarks >= 40 ? 'passed' : 'failed'

          const entry = {
            studentId: student.id,
            studentCode: student.studentId,
            studentName: student.name,
            email: student.email,
            subjectCode: sub.code,
            subjectName: sub.name,
            internalMarks: sc.internal,
            midSemMarks: sc.mid,
            endSemMarks: sc.end,
            totalMarks,
            grade,
            gradePoints,
            status,
            graceMarksApplied: sc.grace,
            attendance: tier.attendance,
            updatedAt: new Date().toISOString(),
            updatedBy: 'University Examination Controller',
          }

          gradebookMarksAccumulator[`${student.id}::${sub.code.toUpperCase()}`] = entry
          gradebookMarksAccumulator[`${student.studentId}::${sub.code.toUpperCase()}`] = entry
        }
      }
    }
  }

  // 8. Write Gradebook Marks Store to Disk
  const dataDir = path.resolve(process.cwd(), 'data')
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true })
  }
  const marksFilePath = path.join(dataDir, 'gradebook_marks.json')
  fs.writeFileSync(marksFilePath, JSON.stringify(gradebookMarksAccumulator, null, 2), 'utf-8')

  // 9. Create Notifications
  await prisma.notification.createMany({
    data: [
      {
        recipientId: superAdmin.id,
        title: 'Institutional Database Seed Completed',
        detail: `Successfully initialized ${LJ_DEPARTMENTS.length} LJ University schools, ${totalProgramsCreated} degree programs, and ${totalStudentsCreated} verified student records.`,
        tone: 'teal',
        read: false,
      },
      {
        recipientId: null,
        title: 'LJ University Semester 4 Results Certified',
        detail: 'The Controller of Examinations has published verified grade reports across all departments.',
        tone: 'blue',
        read: false,
      },
    ],
  })

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(2)
  logger.info('🎉 LJ University Seed Completed Successfully!', {
    durationSeconds: elapsed,
    departments: LJ_DEPARTMENTS.length,
    programs: totalProgramsCreated,
    totalStudents: totalStudentsCreated,
    studentsPerProgram: 15,
    marksEntries: Object.keys(gradebookMarksAccumulator).length / 2,
    adminEmail: 'aarav.kulkarni@rulecraft.edu',
    demoPassword: DEMO_PASSWORD,
  })
}

main()
  .then(async () => {
    await prisma.$disconnect()
  })
  .catch(async (err) => {
    logger.error('Database seed failed', { message: err instanceof Error ? err.message : String(err) })
    await prisma.$disconnect()
    process.exit(1)
  })
