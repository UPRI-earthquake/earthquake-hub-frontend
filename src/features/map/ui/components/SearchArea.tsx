import { Suspense, useEffect, useRef, useState } from "react";
import { FaBroadcastTower, FaMapMarkerAlt } from "react-icons/fa";
import { FiChevronRight, FiLoader, FiSearch, FiX } from "react-icons/fi";
import { GiEarthCrack } from "react-icons/gi";
import { useDebounce } from "@/shared/utils/useDebounce";
import styles from "../styles/SearchArea.module.css";
import { useRemoteSearch } from "../../data/remote/search";
import { SearchCategory, SearchResultsPlace } from "../../types/search";
import { useRemoteGetPlaceDetails } from "../../data/remote/place";
import useMapView from "../../hooks/useMapView";
import { createPortal } from "react-dom";
import { TbLoader2 } from "react-icons/tb";

type LocatedResult = {
  name: string;
  location: string;
};



const categories = [
  { value: "all", label: "All", Icon: null },
  { value: "places", label: "Places", Icon: FaMapMarkerAlt },
  { value: "faultlines", label: "Faults", Icon: GiEarthCrack },
  { value: "stations", label: "Stations", Icon: FaBroadcastTower },
] as const;

const placeScopeLabels: Record<SearchResultsPlace["scope"], string> = {
  barangay: "Barangay",
  district: "District",
  muncity: "Municipality or City",
  province: "Province",
  region: "Region",
};


export default function SearchArea() {
  const [selectedCategory, setSelectedCategory] = useState<SearchCategory>("all");
  const [searchText, setSearchText] = useState("");
  const { setHighlightedPlace } = useMapView();
  
  const [ showResultsPopup, setShowResultsPopup ] = useState<boolean>(false);
  useEffect(() => {
    const hasKeyword = !!searchText.trim();
    setShowResultsPopup(hasKeyword);
    if(!hasKeyword) setSelectedPlaceID(undefined);
  }, [searchText]);

  const [queryKeyword, setQueryKeyword] = useState<string>("");

  const [selectedPlaceID, setSelectedPlaceID] = useState<number>();
  const { data: selectedPlace } = useRemoteGetPlaceDetails(selectedPlaceID);
  useEffect(() => setHighlightedPlace(selectedPlace), [selectedPlace]);

  const { 
    isFetching,
    isFetched,
    data: searchResults
  } = useRemoteSearch(queryKeyword, selectedCategory);

  const isLoading = isFetching || (!!searchText && !isFetched);

  const { changeValue, debouncedValue } = useDebounce({ delay: 300 });

  useEffect(() => {
    if (debouncedValue.trim()) {
      setQueryKeyword(debouncedValue.trim());
    }
  }, [debouncedValue]);

  function handleSearchTextChange(value: string) {
    setSearchText(value);
    changeValue(value);
  }

  const selectPlace = (place: SearchResultsPlace) => {
    setShowResultsPopup(false);
    setSelectedPlaceID(place.id);
  }


  return createPortal(
    <div className={styles.searchAreaContainer}>
      <div className={styles.searchArea}>
        <SearchBar searchText={searchText} isLoading={isLoading} onSearchTextChange={handleSearchTextChange} />
        {showResultsPopup && (
          <SearchResultsPopup
            isLoading={isLoading}
            selectedCategory={selectedCategory}
            onCategoryChange={setSelectedCategory}
            placesResults={searchResults?.places}
            faultsResults={searchResults?.faults}
            stationsResults={searchResults?.stations}

            onPlaceClicked={selectPlace}
          />
        )}
      </div>
    </div>,
    document.body
  );
}



interface SearchBarProps {
  searchText: string;
  onSearchTextChange: (value: string) => void;
  isLoading: boolean;
};

function SearchBar({ searchText, onSearchTextChange, isLoading }: SearchBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  function clearSearch() {
    onSearchTextChange("");
    inputRef.current?.focus();
  }

  return (
    <div className={styles.searchBar} role="search" aria-label="Map search">
      <FiSearch className={styles.searchIcon} aria-hidden="true" />
      <input
        ref={inputRef}
        className={styles.searchInput}
        type="text"
        aria-label="Search for places..."
        placeholder="Search for places..."
        value={searchText}
        onChange={(event) => onSearchTextChange(event.target.value)}
      />
      { isLoading && <div className={styles.loadingIconContainer}>
        <TbLoader2 size={20} className={styles.loadingIcon} />
      </div> }
      {searchText.length > 0 && (
        <button
          className={styles.clearButton}
          type="button"
          aria-label="Clear search"
          onClick={clearSearch}
        >
          <FiX aria-hidden="true" />
        </button>
      )}
    </div>
  );
}


interface SearchResultsPopupProps {
  selectedCategory: SearchCategory;
  onCategoryChange: (category: SearchCategory) => void;
  isLoading: boolean;
  placesResults?: SearchResultsPlace[];
  faultsResults?: LocatedResult[];
  stationsResults?: LocatedResult[];

  onPlaceClicked: (place: SearchResultsPlace) => void;
};

function SearchResultsPopup({
  selectedCategory,
  onCategoryChange,
  isLoading,
  placesResults,
  faultsResults,
  stationsResults,
  onPlaceClicked
}: SearchResultsPopupProps) {

  if (isLoading && !placesResults?.length) {
    return (
      <section className={styles.popup} aria-label="Search results">
        <div className={styles.loading} role="status">Loading search results…</div>
      </section>
    );
  }


  return (
    <section className={styles.popup} aria-label="Search results">
      {/* <header className={styles.categoriesScrollable} role="radiogroup" aria-label="Result category">
        <div className={styles.categories}>
          {categories.map(({ value, label, Icon }) => (
            <button className={styles.pill} data-active={selectedCategory === value} onClick={() => onCategoryChange(value)}>
              { Icon && <Icon className={styles.pillIcon} aria-hidden="true" /> }
              {label}
            </button>
          ))}
        </div>
      </header> */}
      <div className={styles.results}>
        {(selectedCategory === "all" || selectedCategory === "places") && (
          <section className={styles.resultSection}>
            <h2 className={styles.sectionTitle}>Places</h2>
            {placesResults?.length ? (
              <ul className={styles.resultList}>
                {placesResults.map((place) => {
                  const { psgc_code, scope, name, parents } = place;
                  const { muncity, province, region } = parents;
                  const location = [muncity, province, region].filter(Boolean).join(", ");

                  return (
                    <li className={styles.resultRow} key={psgc_code} onClick={() => onPlaceClicked(place)}>
                      <FaMapMarkerAlt className={styles.resultIcon} aria-hidden="true" />
                      <div className={styles.resultText}>
                        <div>{name}</div>
                        <div className={styles.resultSubtext}>
                          {location || placeScopeLabels[scope]}
                        </div>
                      </div>
                      <FiChevronRight className={styles.chevron} aria-hidden="true" />
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className={styles.noResults} role="status">No Results</p>
            )}
          </section>
        )}
        {/* {(selectedCategory === "all" || selectedCategory === "faultlines") && (
          <section>
            <h2 className={styles.sectionTitle}>Fault Lines</h2>
            <ul className={styles.resultList}>
              {faultsResults.map(({ name, location }) => (
                <li className={styles.resultRow} key={`${name}-${location}`}>
                  <GiEarthCrack
                    className={`${styles.resultIcon} ${styles.faultIcon}`}
                    aria-hidden="true"
                  />
                  <div className={styles.resultText}>
                    <div>{name}</div>
                    <div className={styles.resultSubtext}>{location}</div>
                  </div>
                  <FiChevronRight className={styles.chevron} aria-hidden="true" />
                </li>
              ))}
            </ul>
          </section>
        )} */}
        {/* {(selectedCategory === "all" || selectedCategory === "stations") && (
          <section>
            <h2 className={styles.sectionTitle}>Stations</h2>
            <ul className={styles.resultList}>
              {stationsResults.map(({ name, location }) => (
                <li className={styles.resultRow} key={`${name}-${location}`}>
                  <FaBroadcastTower className={styles.resultIcon} aria-hidden="true" />
                  <div className={styles.resultText}>
                    <div>{name}</div>
                    <div className={styles.resultSubtext}>{location}</div>
                  </div>
                  <span className={styles.stationStatus}>Online</span>
                </li>
              ))}
            </ul>
          </section>
        )} */}
      </div>
    </section>
  );
}

