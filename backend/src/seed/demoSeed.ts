import {
  ApplicationStatus,
  AuditAction,
  EmploymentType,
  InterviewStatus,
  InterviewType,
  JobStatus,
  NotificationType,
  OfferStatus,
  PrismaClient,
} from "@prisma/client";
import bcrypt from "bcrypt";

export interface DemoSeedOptions {
  nodeEnv?: string;
  enableDemoSeed?: boolean;
  enableDemoAdmin?: boolean;
  demoPassword?: string;
  generateEmbeddings?: boolean;
}

export interface DemoSeedSummary {
  candidatesCreated: number;
  recruitersCreated: number;
  adminCreated: boolean;
  companiesCreated: number;
  jobsCreated: number;
  applicationsCreated: number;
  interviewsCreated: number;
  offersCreated: number;
  savedJobsCreated: number;
  notificationsCreated: number;
  auditLogsCreated: number;
}

const BCRYPT_ROUNDS = 12;

function daysAgo(days: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d;
}

function daysFromNow(days: number): Date {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d;
}

export interface DemoCandidateSpec {
  name: string;
  email: string;
  headline: string;
  bio: string;
  location: string;
  experienceYears: number;
  education: string;
  phone?: string;
  linkedinUrl?: string;
  githubUrl?: string;
  skills: string[];
}

export function getCandidateProfileExtras(
  candidate: DemoCandidateSpec,
  index: number
): { phone: string; linkedinUrl: string; githubUrl: string } {
  const slug = candidate.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return {
    phone: candidate.phone ?? `+1-555-01${String(index + 1).padStart(2, "0")}`,
    linkedinUrl: candidate.linkedinUrl ?? `https://linkedin.com/in/${slug}`,
    githubUrl: candidate.githubUrl ?? `https://github.com/${slug}`,
  };
}

export function formatDemoJobDescription(job: {
  title: string;
  companyName: string;
  location: string;
  employmentType: EmploymentType;
  experienceMin: number;
  experienceMax: number;
  description: string;
  requiredSkills: string[];
  preferredSkills: string[];
}): string {
  const reqList = job.requiredSkills.join(", ");
  const prefList = job.preferredSkills.length > 0 ? job.preferredSkills.join(", ") : "Cross-functional collaboration";
  const expLabel =
    job.experienceMin === 0 && job.experienceMax <= 1
      ? "0–1 years (Entry / Internship)"
      : `${job.experienceMin}–${job.experienceMax} years`;

  return [
    job.description,
    "",
    "Key Responsibilities:",
    `• Design, build, and maintain production features for ${job.companyName} as a ${job.title}.`,
    `• Collaborate with product, design, and engineering peers through code reviews and technical planning.`,
    `• Write reliable automated tests, monitor service health, and continuously improve system quality.`,
    "",
    "Qualifications & Requirements:",
    `• ${expLabel} of hands-on experience in software engineering or related technical projects.`,
    `• Strong proficiency in ${reqList}.`,
    `• Familiarity with ${prefList} is a strong plus.`,
    `• Work arrangement: ${job.location} (${job.employmentType.replace("_", " ").toLowerCase()}).`,
  ].join("\n");
}

export const DEMO_CANDIDATES: DemoCandidateSpec[] = [
  {
    name: "Aarav Mehta",
    email: "candidate1@hirevora.demo",
    headline: "Full Stack TypeScript Engineer",
    bio: "Building scalable React and Node.js web platforms with PostgreSQL and clean REST APIs.",
    location: "Bengaluru, India",
    experienceYears: 3,
    education: "B.Tech in Computer Science",
    phone: "+1-555-0101",
    skills: ["React", "TypeScript", "Node.js", "PostgreSQL", "Express.js", "Docker"],
  },
  {
    name: "Maya Lin",
    email: "candidate2@hirevora.demo",
    headline: "Backend & Python Platform Engineer",
    bio: "Focused on FastAPI microservices, SQL optimization, and cloud pipelines.",
    location: "Remote",
    experienceYears: 4,
    education: "M.S. in Software Engineering",
    skills: ["Python", "FastAPI", "PostgreSQL", "SQL", "Docker", "AWS"],
  },
  {
    name: "Liam O'Connor",
    email: "candidate3@hirevora.demo",
    headline: "Frontend Product Engineer",
    bio: "Design-minded React and Tailwind developer crafting accessible SaaS interfaces.",
    location: "Dublin, Ireland",
    experienceYears: 2,
    education: "B.Sc. in Computer Applications",
    skills: ["React", "TypeScript", "Next.js", "Tailwind CSS", "GraphQL"],
  },
  {
    name: "Sofia Alvarez",
    email: "candidate4@hirevora.demo",
    headline: "Senior Cloud & DevOps Engineer",
    bio: "Kubernetes, Terraform, and high-availability AWS infrastructure specialist.",
    location: "Madrid, Spain",
    experienceYears: 6,
    education: "B.Eng. in Telecommunications",
    skills: ["AWS", "Docker", "Kubernetes", "PostgreSQL", "Redis", "Node.js"],
  },
  {
    name: "Noah Kim",
    email: "candidate5@hirevora.demo",
    headline: "Applied AI & Data Engineer",
    bio: "Building RAG systems, pgvector search pipelines, and Python ML services.",
    location: "Toronto, Canada",
    experienceYears: 3,
    education: "M.Sc. in Artificial Intelligence",
    skills: ["Python", "Machine Learning", "PostgreSQL", "SQL", "FastAPI", "Docker"],
  },
  {
    name: "Priya Nair",
    email: "candidate6@hirevora.demo",
    headline: "Associate Software Developer",
    bio: "Computer science graduate experienced in React, JavaScript, and REST APIs.",
    location: "Hyderabad, India",
    experienceYears: 1,
    education: "B.E. in Information Technology",
    skills: ["JavaScript", "React", "Node.js", "SQL", "Git"],
  },
  {
    name: "Ethan Brooks",
    email: "candidate7@hirevora.demo",
    headline: "Staff Backend Architect",
    bio: "Distributed systems, event-driven Node.js, and PostgreSQL performance tuning.",
    location: "Austin, TX",
    experienceYears: 8,
    education: "M.S. in Distributed Systems",
    skills: ["Node.js", "TypeScript", "PostgreSQL", "Redis", "AWS", "Kafka"],
  },
  {
    name: "Chloe Dubois",
    email: "candidate8@hirevora.demo",
    headline: "Full Stack JavaScript Developer",
    bio: "Shipping B2B analytics dashboards and Prisma-backed APIs.",
    location: "Paris, France",
    experienceYears: 3,
    education: "M.Eng. in Computer Science",
    skills: ["TypeScript", "React", "Prisma", "PostgreSQL", "Node.js"],
  },
  {
    name: "Rohan Deshmukh",
    email: "candidate9@hirevora.demo",
    headline: "Python & ML Systems Engineer",
    bio: "Productionizing NLP models and vector search backends.",
    location: "Pune, India",
    experienceYears: 5,
    education: "M.Tech in Data Science",
    skills: ["Python", "Machine Learning", "FastAPI", "Docker", "AWS"],
  },
  {
    name: "Hannah Abbott",
    email: "candidate10@hirevora.demo",
    headline: "Junior Frontend Engineer",
    bio: "Passionate about clean component architecture and automated UI testing.",
    location: "London, UK",
    experienceYears: 1,
    education: "B.Sc. in Digital Media Computing",
    skills: ["React", "JavaScript", "Tailwind CSS", "TypeScript"],
  },
  {
    name: "Lucas Ferreira",
    email: "candidate11@hirevora.demo",
    headline: "Senior Java Backend Engineer",
    bio: "Designing resilient Spring Boot financial microservices and high-throughput APIs.",
    location: "Sao Paulo, Brazil",
    experienceYears: 6,
    education: "B.S. in Computer Engineering",
    skills: ["Java", "Spring Boot", "PostgreSQL", "Kafka", "Docker", "AWS"],
  },
  {
    name: "Amara Okafor",
    email: "candidate12@hirevora.demo",
    headline: "Cybersecurity Analyst",
    bio: "Cloud threat detection, SIEM automation, and application vulnerability assessments.",
    location: "Seattle, WA",
    experienceYears: 4,
    education: "M.S. in Information Security",
    skills: ["Cybersecurity", "Python", "AWS", "Linux", "Docker"],
  },
  {
    name: "Zanele Mokoena",
    email: "candidate13@hirevora.demo",
    headline: "Data Analyst & BI Specialist",
    bio: "Turning product telemetry into executive KPIs with SQL, Python, and Recharts.",
    location: "Cape Town, South Africa",
    experienceYears: 3,
    education: "B.Sc. in Statistics",
    skills: ["SQL", "Python", "PostgreSQL", "Data Analytics"],
  },
  {
    name: "Oliver Lindqvist",
    email: "candidate14@hirevora.demo",
    headline: "QA Automation Engineer",
    bio: "Building Playwright, Vitest, and API contract regression suites for SaaS teams.",
    location: "Stockholm, Sweden",
    experienceYears: 4,
    education: "B.Sc. in Software Systems",
    skills: ["TypeScript", "JavaScript", "Testing", "Docker", "Git"],
  },
  {
    name: "Meera Krishnan",
    email: "candidate15@hirevora.demo",
    headline: "UI/UX Product Designer",
    bio: "Crafting design systems, interactive prototypes, and accessible B2B workflows.",
    location: "Chennai, India",
    experienceYears: 4,
    education: "B.Des. in Interaction Design",
    skills: ["Figma", "UI/UX Design", "Tailwind CSS", "React"],
  },
  {
    name: "Daniel Park",
    email: "candidate16@hirevora.demo",
    headline: "Data Scientist",
    bio: "Statistical modeling, churn forecasting, and experimentation platforms.",
    location: "Chicago, IL",
    experienceYears: 5,
    education: "Ph.D. in Quantitative Analytics",
    skills: ["Python", "Machine Learning", "SQL", "PostgreSQL", "Data Analytics"],
  },
  {
    name: "Elena Navarro",
    email: "candidate17@hirevora.demo",
    headline: "Cloud Security & DevSecOps Engineer",
    bio: "Hardening CI/CD pipelines, IAM policies, and containerized workloads.",
    location: "Remote",
    experienceYears: 5,
    education: "M.S. in Cybersecurity",
    skills: ["AWS", "Kubernetes", "Docker", "Cybersecurity", "Linux"],
  },
  {
    name: "Tariq Al-Mansoor",
    email: "candidate18@hirevora.demo",
    headline: "Software Engineering Intern",
    bio: "Final-year CS student building full-stack TypeScript and Python projects.",
    location: "Boston, MA",
    experienceYears: 0,
    education: "B.S. in Computer Science (Expected 2027)",
    skills: ["JavaScript", "TypeScript", "React", "Python", "Git"],
  },
  {
    name: "Clara Jensen",
    email: "candidate19@hirevora.demo",
    headline: "Product Engineer",
    bio: "End-to-end feature ownership from user discovery to React/Node deployment.",
    location: "Copenhagen, Denmark",
    experienceYears: 4,
    education: "M.Sc. in Digital Innovation",
    skills: ["React", "TypeScript", "Node.js", "PostgreSQL", "Tailwind CSS"],
  },
  {
    name: "Vikram Rao",
    email: "candidate20@hirevora.demo",
    headline: "Java & Cloud Microservices Developer",
    bio: "Enterprise payment integrations with Java, Spring Boot, and PostgreSQL.",
    location: "Bengaluru, India",
    experienceYears: 3,
    education: "B.E. in Computer Science",
    skills: ["Java", "Spring Boot", "SQL", "Docker", "AWS"],
  },
  {
    name: "Nadia Kowalski",
    email: "candidate21@hirevora.demo",
    headline: "Frontend React Specialist",
    bio: "Performance-tuned React applications, state machines, and component libraries.",
    location: "Warsaw, Poland",
    experienceYears: 5,
    education: "M.Sc. in Computer Engineering",
    skills: ["React", "TypeScript", "Next.js", "Tailwind CSS", "Testing"],
  },
  {
    name: "Samir Haddad",
    email: "candidate22@hirevora.demo",
    headline: "DevOps & Site Reliability Engineer",
    bio: "Automating zero-downtime deployments, observability, and incident response.",
    location: "Montreal, Canada",
    experienceYears: 4,
    education: "B.Eng. in Software Engineering",
    skills: ["Docker", "Kubernetes", "AWS", "Linux", "Python"],
  },
];

export const DEMO_RECRUITERS = [
  {
    name: "Claire Vance",
    email: "recruiter1@hirevora.demo",
    jobTitle: "Senior Technical Recruiter",
    companyName: "Apex Cloud Systems",
  },
  {
    name: "Marcus Sterling",
    email: "recruiter2@hirevora.demo",
    jobTitle: "Talent Acquisition Lead",
    companyName: "Northstar FinTech",
  },
  {
    name: "Elena Rostova",
    email: "recruiter3@hirevora.demo",
    jobTitle: "Engineering Recruiter",
    companyName: "Veridian Health AI",
  },
  {
    name: "Devon Patel",
    email: "recruiter4@hirevora.demo",
    jobTitle: "People Operations Partner",
    companyName: "Kestrel Robotics",
  },
  {
    name: "Nora Lindholm",
    email: "recruiter5@hirevora.demo",
    jobTitle: "Security Talent Partner",
    companyName: "Aegis Cyber Defense",
  },
  {
    name: "Julian Mercer",
    email: "recruiter6@hirevora.demo",
    jobTitle: "Data & Analytics Recruiter",
    companyName: "Lumina Data Labs",
  },
  {
    name: "Sana Takahashi",
    email: "recruiter7@hirevora.demo",
    jobTitle: "Product Engineering Recruiter",
    companyName: "Cobalt Product Studio",
  },
  {
    name: "Henrik Solberg",
    email: "recruiter8@hirevora.demo",
    jobTitle: "Developer Tools Recruiter",
    companyName: "ForgeDev Platform",
  },
  {
    name: "Aisha Rahman",
    email: "recruiter9@hirevora.demo",
    jobTitle: "AI Research Recruiter",
    companyName: "Synthetix Applied AI",
  },
];

export const DEMO_COMPANIES = [
  {
    name: "Apex Cloud Systems",
    description: "Enterprise cloud observability and distributed developer infrastructure.",
    website: "https://apexcloud.hirevora.demo",
    location: "San Francisco, CA",
  },
  {
    name: "Northstar FinTech",
    description: "Modern treasury, payments, and compliance automation for global teams.",
    website: "https://northstar.hirevora.demo",
    location: "New York, NY",
  },
  {
    name: "Veridian Health AI",
    description: "Clinical workflow intelligence and privacy-first healthcare analytics.",
    website: "https://veridian.hirevora.demo",
    location: "Boston, MA",
  },
  {
    name: "Kestrel Robotics",
    description: "Autonomous warehouse logistics and edge telemetry platforms.",
    website: "https://kestrel.hirevora.demo",
    location: "Austin, TX",
  },
  {
    name: "Aegis Cyber Defense",
    description: "Zero-trust cloud security posture management and threat intelligence.",
    website: "https://aegis.hirevora.demo",
    location: "Seattle, WA",
  },
  {
    name: "Lumina Data Labs",
    description: "Real-time warehouse analytics, BI storytelling, and decision intelligence.",
    website: "https://lumina.hirevora.demo",
    location: "Chicago, IL",
  },
  {
    name: "Cobalt Product Studio",
    description: "Design-driven B2B SaaS product engineering and collaborative workflows.",
    website: "https://cobalt.hirevora.demo",
    location: "London, UK",
  },
  {
    name: "ForgeDev Platform",
    description: "High-velocity CI/CD orchestration and developer experience tooling.",
    website: "https://forgedev.hirevora.demo",
    location: "Toronto, Canada",
  },
  {
    name: "Synthetix Applied AI",
    description: "Production retrieval-augmented generation and multimodal inference systems.",
    website: "https://synthetix.hirevora.demo",
    location: "Remote",
  },
];

export const DEMO_JOBS: Array<{
  title: string;
  companyName: string;
  recruiterEmail: string;
  location: string;
  employmentType: EmploymentType;
  status: JobStatus;
  experienceMin: number;
  experienceMax: number;
  salaryMin: number;
  salaryMax: number;
  description: string;
  requiredSkills: string[];
  preferredSkills: string[];
  daysAgoCreated: number;
}> = [
  {
    title: "Senior Full Stack Engineer",
    companyName: "Apex Cloud Systems",
    recruiterEmail: "recruiter1@hirevora.demo",
    location: "Remote",
    employmentType: "FULL_TIME",
    status: "OPEN",
    experienceMin: 3,
    experienceMax: 6,
    salaryMin: 135000,
    salaryMax: 165000,
    description: "Lead feature development across our React + TypeScript console and Node.js/PostgreSQL APIs.",
    requiredSkills: ["React", "TypeScript", "Node.js", "PostgreSQL"],
    preferredSkills: ["Docker", "AWS", "Redis"],
    daysAgoCreated: 18,
  },
  {
    title: "Platform Python Engineer",
    companyName: "Apex Cloud Systems",
    recruiterEmail: "recruiter1@hirevora.demo",
    location: "San Francisco, CA",
    employmentType: "FULL_TIME",
    status: "OPEN",
    experienceMin: 2,
    experienceMax: 5,
    salaryMin: 125000,
    salaryMax: 155000,
    description: "Design high-throughput telemetry ingestion services using Python, FastAPI, and PostgreSQL.",
    requiredSkills: ["Python", "FastAPI", "PostgreSQL"],
    preferredSkills: ["Docker", "AWS"],
    daysAgoCreated: 15,
  },
  {
    title: "Cloud Infrastructure Engineer",
    companyName: "Apex Cloud Systems",
    recruiterEmail: "recruiter1@hirevora.demo",
    location: "Remote",
    employmentType: "FULL_TIME",
    status: "OPEN",
    experienceMin: 4,
    experienceMax: 8,
    salaryMin: 145000,
    salaryMax: 180000,
    description: "Own multi-region Kubernetes clusters, CI/CD pipelines, and observability tooling.",
    requiredSkills: ["AWS", "Docker", "Kubernetes"],
    preferredSkills: ["PostgreSQL", "Redis"],
    daysAgoCreated: 12,
  },
  {
    title: "Staff Payments Architect",
    companyName: "Northstar FinTech",
    recruiterEmail: "recruiter2@hirevora.demo",
    location: "New York, NY",
    employmentType: "FULL_TIME",
    status: "OPEN",
    experienceMin: 6,
    experienceMax: 10,
    salaryMin: 175000,
    salaryMax: 210000,
    description: "Architect resilient ledger and settlement services with strict auditability.",
    requiredSkills: ["Node.js", "TypeScript", "PostgreSQL", "Kafka"],
    preferredSkills: ["Redis", "AWS"],
    daysAgoCreated: 14,
  },
  {
    title: "Frontend Product Engineer",
    companyName: "Northstar FinTech",
    recruiterEmail: "recruiter2@hirevora.demo",
    location: "Remote",
    employmentType: "FULL_TIME",
    status: "OPEN",
    experienceMin: 2,
    experienceMax: 4,
    salaryMin: 110000,
    salaryMax: 135000,
    description: "Build fast, accessible treasury workflows in React, TypeScript, and Tailwind CSS.",
    requiredSkills: ["React", "TypeScript", "Tailwind CSS"],
    preferredSkills: ["Next.js", "GraphQL"],
    daysAgoCreated: 10,
  },
  {
    title: "Applied AI & RAG Engineer",
    companyName: "Veridian Health AI",
    recruiterEmail: "recruiter3@hirevora.demo",
    location: "Boston, MA",
    employmentType: "FULL_TIME",
    status: "OPEN",
    experienceMin: 2,
    experienceMax: 5,
    salaryMin: 130000,
    salaryMax: 165000,
    description: "Develop grounded retrieval pipelines with pgvector, Python, and FastAPI.",
    requiredSkills: ["Python", "Machine Learning", "PostgreSQL"],
    preferredSkills: ["FastAPI", "Docker"],
    daysAgoCreated: 9,
  },
  {
    title: "Full Stack Healthcare Developer",
    companyName: "Veridian Health AI",
    recruiterEmail: "recruiter3@hirevora.demo",
    location: "Remote",
    employmentType: "FULL_TIME",
    status: "OPEN",
    experienceMin: 2,
    experienceMax: 5,
    salaryMin: 115000,
    salaryMax: 145000,
    description: "Deliver clinician-facing dashboards using React, TypeScript, Prisma, and Node.js.",
    requiredSkills: ["React", "TypeScript", "Node.js", "Prisma"],
    preferredSkills: ["PostgreSQL"],
    daysAgoCreated: 7,
  },
  {
    title: "Frontend Engineering Intern",
    companyName: "Kestrel Robotics",
    recruiterEmail: "recruiter4@hirevora.demo",
    location: "Austin, TX",
    employmentType: "INTERNSHIP",
    status: "OPEN",
    experienceMin: 0,
    experienceMax: 1,
    salaryMin: 45000,
    salaryMax: 55000,
    description: "Join our UI team to build fleet monitoring views in React and TypeScript.",
    requiredSkills: ["React", "JavaScript"],
    preferredSkills: ["TypeScript", "Tailwind CSS"],
    daysAgoCreated: 5,
  },
  {
    title: "Backend Telemetry Contractor",
    companyName: "Kestrel Robotics",
    recruiterEmail: "recruiter4@hirevora.demo",
    location: "Remote",
    employmentType: "CONTRACT",
    status: "OPEN",
    experienceMin: 3,
    experienceMax: 7,
    salaryMin: 120000,
    salaryMax: 150000,
    description: "Scale real-time robot telemetry ingestion using Node.js, Redis, and PostgreSQL.",
    requiredSkills: ["Node.js", "PostgreSQL", "Redis"],
    preferredSkills: ["Docker", "AWS"],
    daysAgoCreated: 4,
  },
  {
    title: "Principal Security Engineer",
    companyName: "Northstar FinTech",
    recruiterEmail: "recruiter2@hirevora.demo",
    location: "New York, NY",
    employmentType: "FULL_TIME",
    status: "DRAFT",
    experienceMin: 6,
    experienceMax: 10,
    salaryMin: 180000,
    salaryMax: 215000,
    description: "Draft role for cloud security posture and application threat modeling.",
    requiredSkills: ["AWS", "Docker"],
    preferredSkills: ["Kubernetes"],
    daysAgoCreated: 3,
  },
  {
    title: "Clinical Data Analyst",
    companyName: "Veridian Health AI",
    recruiterEmail: "recruiter3@hirevora.demo",
    location: "Boston, MA",
    employmentType: "PART_TIME",
    status: "DRAFT",
    experienceMin: 1,
    experienceMax: 3,
    salaryMin: 70000,
    salaryMax: 90000,
    description: "Draft role for SQL-based cohort analytics and reporting.",
    requiredSkills: ["SQL", "Python"],
    preferredSkills: ["PostgreSQL"],
    daysAgoCreated: 2,
  },
  {
    title: "Legacy Systems Maintainer",
    companyName: "Apex Cloud Systems",
    recruiterEmail: "recruiter1@hirevora.demo",
    location: "San Francisco, CA",
    employmentType: "FULL_TIME",
    status: "CLOSED",
    experienceMin: 3,
    experienceMax: 6,
    salaryMin: 120000,
    salaryMax: 140000,
    description: "Closed position for maintaining legacy internal tooling.",
    requiredSkills: ["Node.js", "SQL"],
    preferredSkills: ["Docker"],
    daysAgoCreated: 25,
  },
  {
    title: "QA Automation Specialist",
    companyName: "Kestrel Robotics",
    recruiterEmail: "recruiter4@hirevora.demo",
    location: "Austin, TX",
    employmentType: "FULL_TIME",
    status: "CLOSED",
    experienceMin: 2,
    experienceMax: 4,
    salaryMin: 95000,
    salaryMax: 115000,
    description: "Closed role for end-to-end test automation.",
    requiredSkills: ["TypeScript", "JavaScript"],
    preferredSkills: ["Docker"],
    daysAgoCreated: 28,
  },
  {
    title: "Software Engineer",
    companyName: "Apex Cloud Systems",
    recruiterEmail: "recruiter1@hirevora.demo",
    location: "Hybrid — San Francisco, CA",
    employmentType: "FULL_TIME",
    status: "OPEN",
    experienceMin: 1,
    experienceMax: 3,
    salaryMin: 115000,
    salaryMax: 140000,
    description: "Build core platform APIs, telemetry collectors, and customer-facing developer workflows.",
    requiredSkills: ["TypeScript", "Node.js", "PostgreSQL"],
    preferredSkills: ["React", "Docker"],
    daysAgoCreated: 11,
  },
  {
    title: "React Developer",
    companyName: "Cobalt Product Studio",
    recruiterEmail: "recruiter7@hirevora.demo",
    location: "Remote",
    employmentType: "FULL_TIME",
    status: "OPEN",
    experienceMin: 2,
    experienceMax: 5,
    salaryMin: 110000,
    salaryMax: 138000,
    description: "Craft accessible, responsive React interfaces and reusable design-system components.",
    requiredSkills: ["React", "TypeScript", "Tailwind CSS"],
    preferredSkills: ["Next.js", "Testing"],
    daysAgoCreated: 8,
  },
  {
    title: "Frontend Developer (Entry Level)",
    companyName: "ForgeDev Platform",
    recruiterEmail: "recruiter8@hirevora.demo",
    location: "Toronto, Canada",
    employmentType: "FULL_TIME",
    status: "OPEN",
    experienceMin: 0,
    experienceMax: 2,
    salaryMin: 85000,
    salaryMax: 105000,
    description: "Collaborate with product designers to ship CI/CD pipeline views in React and TypeScript.",
    requiredSkills: ["React", "JavaScript", "TypeScript"],
    preferredSkills: ["Tailwind CSS", "Git"],
    daysAgoCreated: 6,
  },
  {
    title: "Backend Developer",
    companyName: "ForgeDev Platform",
    recruiterEmail: "recruiter8@hirevora.demo",
    location: "Remote",
    employmentType: "FULL_TIME",
    status: "OPEN",
    experienceMin: 2,
    experienceMax: 5,
    salaryMin: 120000,
    salaryMax: 150000,
    description: "Design distributed build-runner orchestration APIs using Node.js, PostgreSQL, and Redis.",
    requiredSkills: ["Node.js", "PostgreSQL", "Docker"],
    preferredSkills: ["Redis", "AWS"],
    daysAgoCreated: 13,
  },
  {
    title: "Java Developer",
    companyName: "Northstar FinTech",
    recruiterEmail: "recruiter2@hirevora.demo",
    location: "Hybrid — New York, NY",
    employmentType: "FULL_TIME",
    status: "OPEN",
    experienceMin: 3,
    experienceMax: 6,
    salaryMin: 135000,
    salaryMax: 165000,
    description: "Build low-latency payment clearing services using Java, Spring Boot, Kafka, and PostgreSQL.",
    requiredSkills: ["Java", "Spring Boot", "PostgreSQL"],
    preferredSkills: ["Kafka", "Docker"],
    daysAgoCreated: 16,
  },
  {
    title: "Python Developer",
    companyName: "Synthetix Applied AI",
    recruiterEmail: "recruiter9@hirevora.demo",
    location: "Remote",
    employmentType: "FULL_TIME",
    status: "OPEN",
    experienceMin: 2,
    experienceMax: 4,
    salaryMin: 118000,
    salaryMax: 145000,
    description: "Build high-concurrency FastAPI inference gateways and async task pipelines in Python.",
    requiredSkills: ["Python", "FastAPI", "SQL"],
    preferredSkills: ["Docker", "PostgreSQL"],
    daysAgoCreated: 9,
  },
  {
    title: "AI/ML Engineer",
    companyName: "Synthetix Applied AI",
    recruiterEmail: "recruiter9@hirevora.demo",
    location: "Remote",
    employmentType: "FULL_TIME",
    status: "OPEN",
    experienceMin: 3,
    experienceMax: 6,
    salaryMin: 150000,
    salaryMax: 190000,
    description: "Fine-tune retrieval ranking models, evaluate RAG accuracy, and scale vector search.",
    requiredSkills: ["Python", "Machine Learning", "PostgreSQL"],
    preferredSkills: ["FastAPI", "AWS"],
    daysAgoCreated: 7,
  },
  {
    title: "Data Analyst",
    companyName: "Lumina Data Labs",
    recruiterEmail: "recruiter6@hirevora.demo",
    location: "Hybrid — Chicago, IL",
    employmentType: "FULL_TIME",
    status: "OPEN",
    experienceMin: 1,
    experienceMax: 3,
    salaryMin: 85000,
    salaryMax: 110000,
    description: "Partner with product teams to analyze funnel metrics using SQL, Python, and BI dashboards.",
    requiredSkills: ["SQL", "Data Analytics", "Python"],
    preferredSkills: ["PostgreSQL"],
    daysAgoCreated: 11,
  },
  {
    title: "Data Scientist",
    companyName: "Lumina Data Labs",
    recruiterEmail: "recruiter6@hirevora.demo",
    location: "Chicago, IL",
    employmentType: "FULL_TIME",
    status: "OPEN",
    experienceMin: 3,
    experienceMax: 6,
    salaryMin: 135000,
    salaryMax: 170000,
    description: "Build forecasting models, causal experimentation frameworks, and customer segmentation.",
    requiredSkills: ["Python", "Machine Learning", "SQL", "Data Analytics"],
    preferredSkills: ["PostgreSQL"],
    daysAgoCreated: 14,
  },
  {
    title: "DevOps Engineer",
    companyName: "ForgeDev Platform",
    recruiterEmail: "recruiter8@hirevora.demo",
    location: "Remote",
    employmentType: "FULL_TIME",
    status: "OPEN",
    experienceMin: 3,
    experienceMax: 6,
    salaryMin: 130000,
    salaryMax: 160000,
    description: "Automate Kubernetes deployments, GitOps workflows, and multi-region observability.",
    requiredSkills: ["Docker", "Kubernetes", "AWS"],
    preferredSkills: ["Linux", "Python"],
    daysAgoCreated: 10,
  },
  {
    title: "Cloud Engineer",
    companyName: "Apex Cloud Systems",
    recruiterEmail: "recruiter1@hirevora.demo",
    location: "San Francisco, CA",
    employmentType: "FULL_TIME",
    status: "OPEN",
    experienceMin: 2,
    experienceMax: 5,
    salaryMin: 128000,
    salaryMax: 158000,
    description: "Provision secure AWS networking, serverless storage, and resilient database clusters.",
    requiredSkills: ["AWS", "Linux", "Docker"],
    preferredSkills: ["Kubernetes", "PostgreSQL"],
    daysAgoCreated: 6,
  },
  {
    title: "Cybersecurity Analyst",
    companyName: "Aegis Cyber Defense",
    recruiterEmail: "recruiter5@hirevora.demo",
    location: "Seattle, WA",
    employmentType: "FULL_TIME",
    status: "OPEN",
    experienceMin: 2,
    experienceMax: 5,
    salaryMin: 120000,
    salaryMax: 150000,
    description: "Monitor cloud telemetry, triage security alerts, and automate threat-hunting playbooks.",
    requiredSkills: ["Cybersecurity", "Linux", "AWS"],
    preferredSkills: ["Python", "Docker"],
    daysAgoCreated: 8,
  },
  {
    title: "Cloud Security Engineer",
    companyName: "Aegis Cyber Defense",
    recruiterEmail: "recruiter5@hirevora.demo",
    location: "Remote",
    employmentType: "FULL_TIME",
    status: "OPEN",
    experienceMin: 4,
    experienceMax: 7,
    salaryMin: 145000,
    salaryMax: 180000,
    description: "Design zero-trust IAM guardrails, container scanning, and SOC2 compliance automation.",
    requiredSkills: ["Cybersecurity", "AWS", "Kubernetes"],
    preferredSkills: ["Docker", "Python"],
    daysAgoCreated: 12,
  },
  {
    title: "QA Engineer",
    companyName: "Cobalt Product Studio",
    recruiterEmail: "recruiter7@hirevora.demo",
    location: "London, UK",
    employmentType: "FULL_TIME",
    status: "OPEN",
    experienceMin: 2,
    experienceMax: 4,
    salaryMin: 90000,
    salaryMax: 115000,
    description: "Own automated API and browser regression testing across weekly SaaS releases.",
    requiredSkills: ["Testing", "TypeScript", "JavaScript"],
    preferredSkills: ["Docker", "Git"],
    daysAgoCreated: 5,
  },
  {
    title: "UI/UX Designer",
    companyName: "Cobalt Product Studio",
    recruiterEmail: "recruiter7@hirevora.demo",
    location: "Hybrid — London, UK",
    employmentType: "FULL_TIME",
    status: "OPEN",
    experienceMin: 2,
    experienceMax: 5,
    salaryMin: 95000,
    salaryMax: 125000,
    description: "Lead end-to-end product design, user research, and design-system governance in Figma.",
    requiredSkills: ["Figma", "UI/UX Design"],
    preferredSkills: ["Tailwind CSS", "React"],
    daysAgoCreated: 9,
  },
  {
    title: "Product Engineer",
    companyName: "Cobalt Product Studio",
    recruiterEmail: "recruiter7@hirevora.demo",
    location: "Remote",
    employmentType: "FULL_TIME",
    status: "OPEN",
    experienceMin: 3,
    experienceMax: 6,
    salaryMin: 125000,
    salaryMax: 155000,
    description: "Ship full-stack customer features from prototype to production in React and Node.js.",
    requiredSkills: ["React", "TypeScript", "Node.js", "PostgreSQL"],
    preferredSkills: ["Tailwind CSS", "Figma"],
    daysAgoCreated: 4,
  },
  {
    title: "AI Engineering Intern",
    companyName: "Synthetix Applied AI",
    recruiterEmail: "recruiter9@hirevora.demo",
    location: "Remote",
    employmentType: "INTERNSHIP",
    status: "OPEN",
    experienceMin: 0,
    experienceMax: 1,
    salaryMin: 48000,
    salaryMax: 60000,
    description: "Work alongside senior ML engineers on prompt evaluation, embeddings, and Python tooling.",
    requiredSkills: ["Python", "Git"],
    preferredSkills: ["Machine Learning", "SQL"],
    daysAgoCreated: 3,
  },
  {
    title: "Junior Data Analyst",
    companyName: "Lumina Data Labs",
    recruiterEmail: "recruiter6@hirevora.demo",
    location: "Chicago, IL",
    employmentType: "FULL_TIME",
    status: "DRAFT",
    experienceMin: 0,
    experienceMax: 2,
    salaryMin: 72000,
    salaryMax: 88000,
    description: "Draft role for entry-level SQL reporting and cohort analysis.",
    requiredSkills: ["SQL", "Data Analytics"],
    preferredSkills: ["Python"],
    daysAgoCreated: 2,
  },
  {
    title: "Senior Security Architect",
    companyName: "Aegis Cyber Defense",
    recruiterEmail: "recruiter5@hirevora.demo",
    location: "Seattle, WA",
    employmentType: "FULL_TIME",
    status: "CLOSED",
    experienceMin: 7,
    experienceMax: 12,
    salaryMin: 185000,
    salaryMax: 220000,
    description: "Closed executive security architecture role.",
    requiredSkills: ["Cybersecurity", "AWS", "Kubernetes"],
    preferredSkills: ["Linux"],
    daysAgoCreated: 29,
  },
];

export async function runDemoSeed(
  prisma: PrismaClient,
  options: DemoSeedOptions = {}
): Promise<DemoSeedSummary> {
  const nodeEnv = options.nodeEnv ?? process.env.NODE_ENV ?? "development";
  const enableDemoSeed =
    options.enableDemoSeed ?? process.env.ENABLE_DEMO_SEED === "true";
  const enableDemoAdmin =
    options.enableDemoAdmin ?? process.env.ENABLE_DEMO_ADMIN === "true";
  const demoPassword = options.demoPassword ?? process.env.DEMO_SEED_PASSWORD;

  if (nodeEnv === "production") {
    throw new Error("Refusing to run demo seed in production (NODE_ENV=production).");
  }
  if (!enableDemoSeed) {
    throw new Error(
      "Demo seed is disabled. Set ENABLE_DEMO_SEED=true to populate isolated demo records."
    );
  }
  if (!demoPassword || demoPassword.length < 8) {
    throw new Error(
      "DEMO_SEED_PASSWORD must be set (minimum 8 characters) to hash demo accounts safely."
    );
  }

  const passwordHash = await bcrypt.hash(demoPassword, BCRYPT_ROUNDS);
  const summary: DemoSeedSummary = {
    candidatesCreated: 0,
    recruitersCreated: 0,
    adminCreated: false,
    companiesCreated: 0,
    jobsCreated: 0,
    applicationsCreated: 0,
    interviewsCreated: 0,
    offersCreated: 0,
    savedJobsCreated: 0,
    notificationsCreated: 0,
    auditLogsCreated: 0,
  };

  // 1. Optional Admin (only when explicitly enabled in non-production)
  let adminUserId: string | null = null;
  if (enableDemoAdmin) {
    const existingAdmin = await prisma.user.findUnique({
      where: { email: "admin@hirevora.demo" },
    });
    if (existingAdmin) {
      adminUserId = existingAdmin.id;
    } else {
      const created = await prisma.user.create({
        data: {
          name: "Demo Platform Admin",
          email: "admin@hirevora.demo",
          passwordHash,
          role: "ADMIN",
          isActive: true,
        },
      });
      adminUserId = created.id;
      summary.adminCreated = true;
    }
  }

  // 2. Demo Companies
  const companyMap = new Map<string, string>();
  for (const c of DEMO_COMPANIES) {
    // Match the reserved demo website as well as the display name so a real
    // company with the same name is never adopted by the demo seed.
    const existing = await prisma.company.findFirst({
      where: { name: c.name, website: c.website },
    });
    if (existing) {
      companyMap.set(c.name, existing.id);
    } else {
      const created = await prisma.company.create({ data: c });
      companyMap.set(c.name, created.id);
      summary.companiesCreated += 1;
    }
  }

  // 3. Skills helper (case-insensitive reuse)
  const skillCache = new Map<string, string>();
  async function getOrCreateSkillId(name: string): Promise<string> {
    const key = name.trim().toLowerCase();
    const cached = skillCache.get(key);
    if (cached) return cached;

    const existing = await prisma.skill.findFirst({
      where: { name: { equals: name.trim(), mode: "insensitive" } },
    });
    if (existing) {
      skillCache.set(key, existing.id);
      return existing.id;
    }
    const created = await prisma.skill.create({ data: { name: name.trim() } });
    skillCache.set(key, created.id);
    return created.id;
  }

  // 4. Demo Recruiters
  const recruiterUserMap = new Map<string, string>();
  for (const r of DEMO_RECRUITERS) {
    const existing = await prisma.user.findUnique({ where: { email: r.email } });
    if (existing) {
      recruiterUserMap.set(r.email, existing.id);
      continue;
    }
    const user = await prisma.user.create({
      data: {
        name: r.name,
        email: r.email,
        passwordHash,
        role: "RECRUITER",
        isActive: true,
      },
    });
    await prisma.recruiterProfile.create({
      data: {
        userId: user.id,
        companyId: companyMap.get(r.companyName) ?? null,
        jobTitle: r.jobTitle,
      },
    });
    recruiterUserMap.set(r.email, user.id);
    summary.recruitersCreated += 1;
  }

  // 5. Demo Candidates + Confirmed Skills
  const candidateProfiles: Array<{ userId: string; profileId: string; email: string }> = [];
  for (const c of DEMO_CANDIDATES) {
    const existingUser = await prisma.user.findUnique({
      where: { email: c.email },
      include: { candidateProfile: true },
    });
    let userId: string;
    let profileId: string;

    if (existingUser?.candidateProfile) {
      userId = existingUser.id;
      profileId = existingUser.candidateProfile.id;
    } else if (existingUser) {
      userId = existingUser.id;
      const extras = getCandidateProfileExtras(c, candidateProfiles.length);
      const profile = await prisma.candidateProfile.create({
        data: {
          userId: existingUser.id,
          headline: c.headline,
          bio: c.bio,
          location: c.location,
          experienceYears: c.experienceYears,
          education: c.education,
          phone: extras.phone,
          linkedinUrl: extras.linkedinUrl,
          githubUrl: extras.githubUrl,
        },
      });
      profileId = profile.id;
    } else {
      const user = await prisma.user.create({
        data: {
          name: c.name,
          email: c.email,
          passwordHash,
          role: "CANDIDATE",
          isActive: true,
        },
      });
      const extras = getCandidateProfileExtras(c, candidateProfiles.length);
      const profile = await prisma.candidateProfile.create({
        data: {
          userId: user.id,
          headline: c.headline,
          bio: c.bio,
          location: c.location,
          experienceYears: c.experienceYears,
          education: c.education,
          phone: extras.phone,
          linkedinUrl: extras.linkedinUrl,
          githubUrl: extras.githubUrl,
        },
      });
      userId = user.id;
      profileId = profile.id;
      summary.candidatesCreated += 1;
    }

    for (const skillName of c.skills) {
      const skillId = await getOrCreateSkillId(skillName);
      const existingLink = await prisma.candidateSkill.findFirst({
        where: { candidateId: profileId, skillId },
      });
      if (!existingLink) {
        await prisma.candidateSkill.create({
          data: { candidateId: profileId, skillId, isVerified: false },
        });
      }
    }

    candidateProfiles.push({ userId, profileId, email: c.email });
  }

  // 6. Demo Jobs + JobSkills
  const jobRecords: Array<{ id: string; title: string; status: JobStatus; recruiterId: string }> = [];
  for (const j of DEMO_JOBS) {
    const companyId = companyMap.get(j.companyName);
    const recruiterId = recruiterUserMap.get(j.recruiterEmail);
    if (!companyId || !recruiterId) continue;

    const existingJob = await prisma.job.findFirst({
      // Reuse only demo-owned jobs. A real recruiter may have independently
      // posted the same title for the same company.
      where: { title: j.title, companyId, recruiterId },
    });

    if (existingJob) {
      jobRecords.push({
        id: existingJob.id,
        title: existingJob.title,
        status: existingJob.status,
        recruiterId: existingJob.recruiterId,
      });
      continue;
    }

    const createdJob = await prisma.job.create({
      data: {
        title: j.title,
        companyId,
        recruiterId,
        location: j.location,
        employmentType: j.employmentType,
        status: j.status,
        experienceMin: j.experienceMin,
        experienceMax: j.experienceMax,
        salaryMin: j.salaryMin,
        salaryMax: j.salaryMax,
        description: formatDemoJobDescription(j),
        createdAt: daysAgo(j.daysAgoCreated),
      },
    });

    for (const skillName of j.requiredSkills) {
      const skillId = await getOrCreateSkillId(skillName);
      await prisma.jobSkill.create({
        data: { jobId: createdJob.id, skillId, isRequired: true },
      });
    }
    for (const skillName of j.preferredSkills) {
      const skillId = await getOrCreateSkillId(skillName);
      const alreadyReq = await prisma.jobSkill.findFirst({
        where: { jobId: createdJob.id, skillId },
      });
      if (!alreadyReq) {
        await prisma.jobSkill.create({
          data: { jobId: createdJob.id, skillId, isRequired: false },
        });
      }
    }

    jobRecords.push({
      id: createdJob.id,
      title: createdJob.title,
      status: createdJob.status,
      recruiterId: createdJob.recruiterId,
    });
    summary.jobsCreated += 1;
  }

  // 7. Demo Applications (84 across OPEN jobs & multiple stages)
  const openJobs = jobRecords.filter((j) => j.status === "OPEN");
  const stagePlan: ApplicationStatus[] = [
    "APPLIED",
    "SCREENING",
    "SHORTLISTED",
    "INTERVIEW",
    "OFFER",
    "HIRED",
    "REJECTED",
  ];

  const createdApps: Array<{
    id: string;
    status: ApplicationStatus;
    candidateUserId: string;
    recruiterId: string;
    jobTitle: string;
  }> = [];

  for (let idx = 0; idx < 84 && openJobs.length > 0; idx += 1) {
    const candidate = candidateProfiles[idx % candidateProfiles.length];
    const job = openJobs[(idx + Math.floor(idx / candidateProfiles.length)) % openJobs.length];
    const targetStatus = stagePlan[idx % stagePlan.length];

    const existingApp = await prisma.application.findUnique({
      where: { candidateId_jobId: { candidateId: candidate.profileId, jobId: job.id } },
    });

    if (existingApp) {
      createdApps.push({
        id: existingApp.id,
        status: existingApp.status,
        candidateUserId: candidate.userId,
        recruiterId: job.recruiterId,
        jobTitle: job.title,
      });
      continue;
    }

    const appliedDate = daysAgo(1 + (idx % 28));
    const app = await prisma.application.create({
      data: {
        candidateId: candidate.profileId,
        jobId: job.id,
        status: targetStatus,
        coverLetter: `Excited to apply for the ${job.title} position and contribute to the engineering team.`,
        appliedAt: appliedDate,
      },
    });

    await prisma.applicationStatusHistory.create({
      data: {
        applicationId: app.id,
        oldStatus: null,
        newStatus: "APPLIED",
        changedBy: candidate.userId,
        comment: "Application submitted",
        changedAt: appliedDate,
      },
    });

    if (targetStatus !== "APPLIED") {
      await prisma.applicationStatusHistory.create({
        data: {
          applicationId: app.id,
          oldStatus: "APPLIED",
          newStatus: targetStatus,
          changedBy: job.recruiterId,
          comment: `Moved to ${targetStatus}`,
          changedAt: daysAgo(Math.max(0, (idx % 18) - 1)),
        },
      });
    }

    createdApps.push({
      id: app.id,
      status: app.status,
      candidateUserId: candidate.userId,
      recruiterId: job.recruiterId,
      jobTitle: job.title,
    });
    summary.applicationsCreated += 1;
  }

  // 8. Saved Jobs
  for (let i = 0; i < 6 && i < candidateProfiles.length && openJobs.length > 0; i += 1) {
    const cand = candidateProfiles[i];
    const job = openJobs[(i + 2) % openJobs.length];
    const existingSaved = await prisma.savedJob.findFirst({
      where: { candidateId: cand.profileId, jobId: job.id },
    });
    if (!existingSaved) {
      await prisma.savedJob.create({
        data: { candidateId: cand.profileId, jobId: job.id },
      });
      summary.savedJobsCreated += 1;
    }
  }

  // 9. Interviews
  const interviewApps = createdApps.filter((a) =>
    ["INTERVIEW", "OFFER", "HIRED"].includes(a.status)
  );
  const interviewStatuses: InterviewStatus[] = ["SCHEDULED", "COMPLETED", "CANCELLED"];
  const interviewTypes: InterviewType[] = ["TECHNICAL", "VIDEO", "HR", "ONSITE"];

  for (let i = 0; i < interviewApps.length; i += 1) {
    const app = interviewApps[i];
    const existingInt = await prisma.interview.findFirst({
      where: { applicationId: app.id },
    });
    if (existingInt) continue;

    const status = interviewStatuses[i % interviewStatuses.length];
    await prisma.interview.create({
      data: {
        applicationId: app.id,
        scheduledBy: app.recruiterId,
        interviewType: interviewTypes[i % interviewTypes.length],
        scheduledAt: status === "COMPLETED" ? daysAgo(2 + i) : daysFromNow(2 + i),
        duration: 45,
        meetingLink: "https://meet.hirevora.demo/session-" + (i + 1),
        status,
        feedback: status === "COMPLETED" ? "Strong system design and collaboration." : null,
      },
    });
    summary.interviewsCreated += 1;
  }

  // 10. Offers
  const offerApps = createdApps.filter((a) => a.status === "OFFER" || a.status === "HIRED");
  const offerStatuses: OfferStatus[] = ["PENDING", "ACCEPTED", "REJECTED", "WITHDRAWN"];

  for (let i = 0; i < offerApps.length; i += 1) {
    const app = offerApps[i];
    const existingOffer = await prisma.offer.findUnique({
      where: { applicationId: app.id },
    });
    if (existingOffer) continue;

    const status: OfferStatus =
      app.status === "HIRED" ? "ACCEPTED" : offerStatuses[i % offerStatuses.length];

    await prisma.offer.create({
      data: {
        applicationId: app.id,
        createdBy: app.recruiterId,
        salary: 140000 + i * 5000,
        startDate: daysFromNow(21 + i * 3),
        expiryDate: daysFromNow(7 + i * 2),
        notes: `Demo compensation offer for ${app.jobTitle}`,
        status,
        acceptedAt: status === "ACCEPTED" ? daysAgo(1) : null,
        rejectedAt: status === "REJECTED" ? daysAgo(1) : null,
      },
    });
    summary.offersCreated += 1;
  }

  // 11. Notifications
  for (let i = 0; i < 6 && i < candidateProfiles.length; i += 1) {
    const cand = candidateProfiles[i];
    const title = `Application Update #${i + 1}`;
    const existingNotif = await prisma.notification.findFirst({
      where: { userId: cand.userId, title },
    });
    if (!existingNotif) {
      await prisma.notification.create({
        data: {
          userId: cand.userId,
          type: NotificationType.APPLICATION_STATUS_CHANGED,
          title,
          message: "Your demo application status was updated.",
          isRead: i % 2 === 0,
        },
      });
      summary.notificationsCreated += 1;
    }
  }

  // 12. Audit Logs
  const auditActorId = adminUserId ?? recruiterUserMap.get("recruiter1@hirevora.demo") ?? null;
  if (auditActorId) {
    for (let i = 0; i < 4 && i < openJobs.length; i += 1) {
      const job = openJobs[i];
      const existingAudit = await prisma.auditLog.findFirst({
        where: { entityType: "JOB", entityId: job.id, action: AuditAction.JOB_PUBLISHED },
      });
      if (!existingAudit) {
        await prisma.auditLog.create({
          data: {
            userId: job.recruiterId,
            action: AuditAction.JOB_PUBLISHED,
            entityType: "JOB",
            entityId: job.id,
            metadata: { title: job.title, source: "demo-seed" },
          },
        });
        summary.auditLogsCreated += 1;
      }
    }
  }

  // 13. Optional embeddings (explicit opt-in only)
  if (options.generateEmbeddings) {
    const { ensureCandidateEmbedding, ensureJobEmbedding } = await import(
      "../services/embeddingService.js"
    );
    for (let i = 0; i < Math.min(3, candidateProfiles.length); i += 1) {
      const cand = candidateProfiles[i];
      const spec = DEMO_CANDIDATES[i];
      if (!spec) continue;
      await ensureCandidateEmbedding({
        candidateId: cand.profileId,
        headline: spec.headline,
        bio: spec.bio,
        location: spec.location,
        experienceYears: spec.experienceYears,
        education: null,
        confirmedSkills: spec.skills,
        parsedResumeData: null,
      }).catch(() => null);
    }
    for (let i = 0; i < Math.min(3, openJobs.length); i += 1) {
      const job = openJobs[i];
      const spec = DEMO_JOBS.find((j) => j.title === job.title);
      if (!spec) continue;
      await ensureJobEmbedding({
        jobId: job.id,
        title: spec.title,
        description: spec.description,
        location: spec.location,
        employmentType: spec.employmentType,
        experienceMin: spec.experienceMin,
        experienceMax: spec.experienceMax,
        requiredSkills: spec.requiredSkills,
        preferredSkills: spec.preferredSkills,
      }).catch(() => null);
    }
  }

  return summary;
}
