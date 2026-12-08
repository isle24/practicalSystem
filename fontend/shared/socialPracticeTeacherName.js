export function socialPracticeTeacherName(value) {
  const name = String(value ?? '').trim();
  return name.includes('\uFFFD') || /^[?？\s]+$/u.test(name) ? '' : name;
}
