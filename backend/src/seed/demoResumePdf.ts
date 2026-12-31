/**
 * Builds a minimal, valid single-page PDF 1.4 buffer for demo showcase resumes.
 * Contains no external dependencies and produces extractable text for unpdf.
 */
function escapePdfText(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

export function buildDemoResumePdfBuffer(lines: string[]): Buffer {
  const streamLines = [
    "BT",
    "/F1 11 Tf",
    "50 750 Td",
    "16 TL",
    ...lines.map((line, index) =>
      index === 0 ? `(${escapePdfText(line)}) Tj` : `T* (${escapePdfText(line)}) Tj`
    ),
    "ET",
  ].join("\n");

  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamLines, "utf8")} >>\nstream\n${streamLines}\nendstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, "utf8");
}

export const PRIMARY_DEMO_CANDIDATE_RESUME_LINES = [
  "Aarav Mehta - Full Stack TypeScript Engineer",
  "Location: Bengaluru, India | Phone: +1-555-0101",
  "LinkedIn: https://linkedin.com/in/aarav-mehta | GitHub: https://github.com/aarav-mehta",
  "",
  "Summary:",
  "Full Stack Engineer with 3 years of experience building React, TypeScript, Node.js,",
  "and PostgreSQL web applications with clean REST APIs and automated test suites.",
  "",
  "Core Technical Skills:",
  "React, TypeScript, Node.js, PostgreSQL, Express.js, Docker",
  "",
  "Education:",
  "B.Tech in Computer Science",
  "",
  "Selected Experience:",
  "- Designed and shipped customer-facing SaaS dashboards using React and TypeScript.",
  "- Built Express and PostgreSQL APIs with Prisma ORM and role-based access control.",
];
