export const DIMENSIONS = [
    "overlap",
    "duplication",
    "signature",
    "dependency",
    "hygiene",
];
export const DIMENSION_WEIGHTS = {
    overlap: 0.26,
    duplication: 0.24,
    signature: 0.2,
    dependency: 0.16,
    hygiene: 0.14,
};
export const DIMENSION_LABELS = {
    overlap: "Overlap / 改动重叠",
    duplication: "Duplication / 重复劳动",
    signature: "Signature / 契约断裂",
    dependency: "Dependency / 依赖冲突",
    hygiene: "Hygiene / 补丁卫生",
};
