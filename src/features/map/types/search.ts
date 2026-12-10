
export type SearchCategory = "all" | "places" | "faultlines" | "stations";

export interface SearchResultsPlace {
  id: number;
  scope: "barangay" | "district" | "muncity" | "province" | "region";
  psgc_code: string;
  name: string;
  parents: {
    muncity?: string;
    province?: string;
    region?: string;
  };
};

export interface SearchResultFault {
  name: string;
  location: string;
}

export interface SearchResultStation {
  name: string;
  location: string;
}

export interface SearchResultsData {
  places: SearchResultsPlace[];
  faults: SearchResultFault[];
  stations: SearchResultStation[];
}