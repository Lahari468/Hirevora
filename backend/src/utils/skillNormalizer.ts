const SKILL_ALIASES: Record<string, string> = {
  ts: "TypeScript",
  typescript: "TypeScript",
  js: "JavaScript",
  javascript: "JavaScript",
  ecmascript: "JavaScript",
  react: "React",
  reactjs: "React",
  "react.js": "React",
  nextjs: "Next.js",
  "next.js": "Next.js",
  node: "Node.js",
  nodejs: "Node.js",
  "node.js": "Node.js",
  express: "Express.js",
  expressjs: "Express.js",
  "express.js": "Express.js",
  postgres: "PostgreSQL",
  postgresql: "PostgreSQL",
  psql: "PostgreSQL",
  mysql: "MySQL",
  mongodb: "MongoDB",
  mongo: "MongoDB",
  redis: "Redis",
  prisma: "Prisma",
  python: "Python",
  py: "Python",
  java: "Java",
  "c++": "C++",
  cpp: "C++",
  "c#": "C#",
  csharp: "C#",
  go: "Go",
  golang: "Go",
  rust: "Rust",
  sql: "SQL",
  html: "HTML",
  html5: "HTML",
  css: "CSS",
  css3: "CSS",
  tailwind: "Tailwind CSS",
  tailwindcss: "Tailwind CSS",
  "tailwind css": "Tailwind CSS",
  docker: "Docker",
  k8s: "Kubernetes",
  kubernetes: "Kubernetes",
  aws: "AWS",
  "amazon web services": "AWS",
  gcp: "Google Cloud",
  "google cloud": "Google Cloud",
  azure: "Microsoft Azure",
  git: "Git",
  github: "GitHub",
  graphql: "GraphQL",
  rest: "REST APIs",
  "rest api": "REST APIs",
  "rest apis": "REST APIs",
  ml: "Machine Learning",
  "machine learning": "Machine Learning",
  ai: "Artificial Intelligence",
  "deep learning": "Deep Learning",
  nlp: "NLP",
  rag: "RAG",
  pytorch: "PyTorch",
  tensorflow: "TensorFlow",
  "scikit-learn": "scikit-learn",
  sklearn: "scikit-learn",
  pandas: "Pandas",
  numpy: "NumPy",
  fastapi: "FastAPI",
  vite: "Vite",
  vitest: "Vitest",
  jest: "Jest",
  "product strategy": "Product Strategy",
  "ui/ux design": "UI/UX Design",
  vue: "Vue.js",
  vuejs: "Vue.js",
  "vue.js": "Vue.js",
  angular: "Angular",
  angularjs: "Angular",
  "angular.js": "Angular",
  svelte: "Svelte",
  sveltejs: "Svelte",
  "svelte.js": "Svelte",
  "react native": "React Native",
  "react-native": "React Native",
  dotnet: ".NET",
  ".net": ".NET",
  "asp.net": "ASP.NET",
  "c sharp": "C#",
  "spring boot": "Spring Boot",
  springboot: "Spring Boot",
  django: "Django",
  flask: "Flask",
  sass: "Sass",
  scss: "SCSS",
  "ci/cd": "CI/CD",
  cicd: "CI/CD",
  "ci-cd": "CI/CD",
  terraform: "Terraform",
  kafka: "Apache Kafka",
  "apache kafka": "Apache Kafka",
  spark: "Apache Spark",
  "apache spark": "Apache Spark",
  elasticsearch: "Elasticsearch",
  "elastic search": "Elasticsearch",
  "sql server": "SQL Server",
  mssql: "SQL Server",
  "ms azure": "Microsoft Azure",
  "aws lambda": "AWS Lambda",
  genai: "Generative AI",
  "generative ai": "Generative AI",
  llm: "LLMs",
  llms: "LLMs",
};

/**
 * Normalize a single raw skill label against Hirevora's canonical taxonomy.
 * Returns null if the input is empty or non-meaningful.
 */
export function normalizeSkillName(raw: string): string | null {
  const cleaned = raw.trim().replace(/\s+/g, " ");
  if (!cleaned || cleaned.length > 80) {
    return null;
  }

  const lower = cleaned.toLowerCase();
  if (SKILL_ALIASES[lower]) {
    return SKILL_ALIASES[lower];
  }

  return cleaned;
}

/**
 * Normalize and deduplicate a list of raw skill strings (case-insensitively),
 * optionally matching against existing database skill names.
 */
export function normalizeSkillList(
  rawSkills: string[],
  existingDbSkills: string[] = []
): string[] {
  const dbLookup = new Map<string, string>();
  for (const name of existingDbSkills) {
    dbLookup.set(name.toLowerCase(), name);
  }

  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of rawSkills) {
    const canonical = normalizeSkillName(raw);
    if (!canonical) continue;

    const lower = canonical.toLowerCase();
    const matchedName = dbLookup.get(lower) ?? canonical;
    const dedupeKey = matchedName.toLowerCase();

    if (!seen.has(dedupeKey)) {
      seen.add(dedupeKey);
      result.push(matchedName);
    }
  }

  return result;
}
