


export type Place = {
  id: number;
  scope: "barangay" | "district" | "muncity" | "province" | "region";
  psgc_code: string;
  name: string;
  parents: {
    muncity?: string;
    province?: string;
    region?: string;
  };
  geometry: {
    type: "Polygon",
    coordinates: [number, number][][]
  } | {
    type: "MultiPolygon",
    coordinates: [number, number][][][]
  };
};