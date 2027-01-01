/** Every coaching line in the app. Cue codes double as clip names in /public/audio/th. */
export const CUES = {
  idle: "เตรียมตัวให้พร้อม",
  no_body: "ขยับให้เห็นช่วงบน",
  show_arms: "ถอยให้เห็นแขนทั้งสองข้าง",
  turn_front: "หันหน้าเข้าหากล้อง",
  turn_side: "หันข้างให้กล้อง",
  low_light: "แสงน้อยไปนิด เปิดไฟเพิ่ม",
  hold: "ดีแล้ว เริ่มนับ ค้างไว้",
  hold_on: "ค้างต่ออีกนิด",
  released: "ยังไม่ครบ กลับมาค้างต่อ",
  rest: "พักสบายๆ หายใจลึกๆ",
  completed: "เยี่ยมมาก จบท่านี้แล้ว",
  lower_shoulder_left: "ค่อยๆ ลดไหล่ซ้ายลง",
  lower_shoulder_right: "ค่อยๆ ลดไหล่ขวาลง",
  lower_shoulders: "ผ่อนไหล่ทั้งสองข้างลง",
  chin_retract: "เก็บคางไปด้านหลังตรงๆ",
  chin_no_nod: "มองตรง ไม่ก้มหน้า",
  chin_no_lift: "ลดคางลงนิดหนึ่ง",
  trunk_still: "ลำตัวนิ่ง ไม่เอนหลัง",
  turn_head_left: "หันหน้าไปทางซ้ายช้าๆ",
  turn_head_right: "หันหน้าไปทางขวาช้าๆ",
  look_armpit_left: "ก้มมองรักแร้ซ้าย",
  look_armpit_right: "ก้มมองรักแร้ขวา",
  ease_stretch: "ผ่อนกลับมานิดหนึ่ง",
  w_raise: "ยกแขนเป็นรูปตัว W",
  w_bend: "งอศอกให้ได้มุมฉาก",
  w_forearm_up: "ตั้งปลายแขนขึ้นตรงๆ",
  w_squeeze: "บีบสะบัก ดึงศอกไปหลัง",
  chest_raise: "กางแขนออกระดับไหล่",
  chest_open: "เหยียดแขนออกอีกนิด",
  chest_back: "ดึงศอกไปหลัง เปิดอก",
  no_twist: "ลำตัวตรง ไม่บิดตัว",
  level_shoulders: "ปรับไหล่ให้เสมอกัน",
  // Spoken only when a hold is really complete, so the voice and the counter always agree.
  rep_1: "ครบหนึ่งครั้งแล้ว พักก่อน",
  rep_2: "ครบสองครั้งแล้ว พักก่อน",
  rep_3: "ครบสามครั้งแล้ว พักก่อน",
  rep_4: "ครบสี่ครั้งแล้ว พักก่อน",
  rep_5: "ครบห้าครั้งแล้ว พักก่อน",
  rep_6: "ครบหกครั้งแล้ว พักก่อน",
  rep_7: "ครบเจ็ดครั้งแล้ว พักก่อน",
  rep_8: "ครบแปดครั้งแล้ว พักก่อน",
  rep_9: "ครบเก้าครั้งแล้ว พักก่อน",
  rep_10: "ครบสิบครั้งแล้ว พักก่อน",
  rep_11: "ครบสิบเอ็ดครั้งแล้ว พักก่อน",
  rep_12: "ครบสิบสองครั้งแล้ว พักก่อน",
  rep_13: "ครบสิบสามครั้งแล้ว พักก่อน",
  rep_14: "ครบสิบสี่ครั้งแล้ว พักก่อน",
} as const;

export type CueCode = keyof typeof CUES;

/** What to say after `reps` finished repetitions. */
export function repCue(reps: number): CueCode {
  const code = `rep_${reps}`;
  return code in CUES ? (code as CueCode) : "rest";
}
