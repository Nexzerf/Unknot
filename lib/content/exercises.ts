import type { ExerciseId, ExercisePrescription, ExerciseSide } from "@/lib/biomechanics/exercises";
import type { PainZone } from "@/lib/biomechanics/routine";

export interface ExerciseCopy {
  name: string;
  subtitle: string;
  benefit: string;
  steps: string[];
  caution: string;
  viewHint: string;
}

export const EXERCISE_COPY: Record<ExerciseId, ExerciseCopy> = {
  "chin-tuck": {
    name: "เก็บคาง",
    subtitle: "แก้คอยื่น",
    benefit: "ปลุกกล้ามเนื้อคอมัดลึกให้กลับมาช่วยพยุงศีรษะ",
    steps: [
      "นั่งหันข้างให้กล้อง หลังตรง ไหล่สบายๆ",
      "เลื่อนคางไปด้านหลังตรงๆ เหมือนทำคางสองชั้น",
      "มองตรงตลอด ไม่ก้มและไม่เงยหน้า",
    ],
    caution: "รู้สึกตึงท้ายทอยเบาๆ ได้ แต่ไม่ควรเจ็บหรือเวียนหัว",
    viewHint: "หันข้างให้กล้อง",
  },
  "levator-stretch": {
    name: "ก้มมองรักแร้",
    subtitle: "ยืดกล้ามเนื้อสะบักจม",
    benefit: "คลายมัดกล้ามเนื้อที่ดึงรั้งจากต้นคอลงมาถึงมุมสะบัก",
    steps: [
      "นั่งหันหน้าเข้ากล้อง วางมือสบายๆ ข้างตัว",
      "หันหน้าไปด้านข้างราว 45 องศา แล้วก้มมองรักแร้",
      "ปล่อยไหล่อีกข้างให้หนักลง ไม่ยกตามขึ้นมา",
    ],
    caution: "ยืดแค่พอตึงสบาย ไม่ต้องใช้มือกดศีรษะแรงๆ",
    viewHint: "หันหน้าเข้ากล้อง",
  },
  "w-retraction": {
    name: "บีบสะบักตัว W",
    subtitle: "เสริมแรงกล้ามเนื้อรอบสะบัก",
    benefit: "ฝึกกล้ามเนื้อส่วนล่างของสะบักให้ช่วยดึงไหล่กลับเข้าที่",
    steps: [
      "ยกแขนสองข้าง งอศอกราว 90 องศาเป็นรูปตัว W",
      "บีบสะบักเข้าหากัน แล้วดึงศอกลงและไปด้านหลัง",
      "ผ่อนไหล่ให้ห่างจากหูตลอดเวลา",
    ],
    caution: "ถ้ายกแขนแล้วเจ็บหัวไหล่ ให้ลดความสูงของแขนลง",
    viewHint: "หันหน้าเข้ากล้อง เห็นแขนทั้งสองข้าง",
  },
  "chest-opener": {
    name: "เปิดหน้าอก",
    subtitle: "แก้ไหล่ห่อ",
    benefit: "ยืดกล้ามเนื้อหน้าอกที่หดสั้นจากการนั่งหน้าจอนานๆ",
    steps: [
      "กางแขนออกสองข้างในระดับไหล่",
      "ดึงศอกไปด้านหลังช้าๆ จนรู้สึกอกเปิด",
      "ลำตัวหันตรง ไหล่สองข้างเสมอกัน",
    ],
    caution: "หายใจตามปกติ ไม่แอ่นหลังช่วงล่าง",
    viewHint: "หันหน้าเข้ากล้อง เห็นแขนทั้งสองข้าง",
  },
};

export const SIDE_LABEL: Record<ExerciseSide, string> = {
  left: "ข้างซ้าย",
  right: "ข้างขวา",
  both: "สองข้าง",
};

export const ZONE_LABEL: Record<PainZone, string> = {
  neck: "ท้ายทอยและคอ",
  "trap-left": "บ่าซ้าย",
  "trap-right": "บ่าขวา",
  "scapula-left": "ร่องสะบักซ้าย",
  "scapula-right": "ร่องสะบักขวา",
  chest: "หน้าอก",
};

export function prescriptionText(
  { reps, side }: ExercisePrescription,
  holdSeconds: number,
  sided: boolean,
): string {
  const dose = `${reps} ครั้ง ค้าง ${holdSeconds} วินาที`;
  return sided ? `${SIDE_LABEL[side]} ${dose}` : dose;
}
