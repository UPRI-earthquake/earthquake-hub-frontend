export interface EarthquakeShortInfo {
  OT: string;
  publicID: string;

  magnitude_value: number;
  depth_value: number;
  place: string;
  text?: string | null;
  last_modification: string;
  latitude_value: number;
  longitude_value: number;
}

export interface EarthquakesDataFilter {
  searchText?: string;
  scope?: "all" | "latest";
  magMin?: number;
  magMax?: number;
  startDate?: string;
  endDate?: string;
}

export interface StreamEarthquake {
  publicID: string,
  OT: string,
  depth_value: number,
  eventType: string,
  last_modification: string,
  latitude_value: number,
  longitude_value: number,
  magnitude_value: number,
  method: string,
  place: string,
  text: string
}


export interface RecentNearbyEQ {
  publicID: string;

  OT: string;
  depth_value: number;
  latitude_value: number;
  longitude_value: number;
  magnitude_value: number;
  place: string;
}