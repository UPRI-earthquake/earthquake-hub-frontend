import { TbInfoCircle, TbLocation } from "react-icons/tb";
import styles from "../../styles/floating/RecentNearbyEQBar.module.css";
import { FaClock, FaInfo, FaMapPin } from "react-icons/fa";
import { RecentNearbyEQ } from "@/features/map/types/earthquake";
import { calculateDistance } from "@/shared/utils/distanceCalculator";
import { formatRelativeTime, formatTimestamp } from "@/shared/utils/date";
import Button from "@/shared/ui/components/Button";
import { useMap } from "react-leaflet";
import { useCallback } from "react";
import useMapView from "@/features/map/hooks/useMapView";
import useRecentNearbyEQ from "@/features/map/hooks/useRecentNearbyEQ";


export default function RecentNearbyEQBar() {
  const { mapRef } = useMapView();

  const { earthquake: eq, isActive, distanceKM, magnitude, timeLapsed, locationName } = useRecentNearbyEQ();

  const locateEq = () => {
    mapRef.current?.flyTo([ eq.latitude_value, eq.longitude_value ], 11);
  };

  if(!eq) return (<></>);

  return (
    <div className={styles.barContainer} data-active={isActive}>
      <header className={styles.barHeader}>
        <span>RECENT NEARBY EARTHQUAKE</span>
      </header>
      <main className={styles.bar}>
        <div className={styles.backgroundContainer}>
          <div className={styles.background}>
            <div className={styles.bgCirc1} />
            <div className={styles.bgCirc2} />
            <div className={styles.bgCirc3} />
          </div>
        </div>
        <section className={styles.votesSection}></section>
        <section className={styles.locSection}>
          <TbLocation className={styles.sectionIcon}/>
          <div>
            <div className={styles.location}>near <strong>{locationName}</strong></div>
            <div className={styles.locationRelative}>~{distanceKM}km away</div>
          </div>
        </section>
        <section className={styles.magSection}>
          <div className={styles.magnitude}>M{magnitude}</div>
        </section>
        <section className={styles.timeSection}>
          <FaClock className={styles.sectionIcon} />
          <div>
            <div className={styles.timestamp}>{formatTimestamp(eq.OT)}</div>
            <div className={styles.timeRelative}>{timeLapsed}</div>
          </div>
        </section>
        <section className={styles.actionsSection}>
            <a target="_blank" href={`/earthquake-detail?id=${eq.publicID}`}>
              <Button className={styles.infoBtn} title="View earthquake details"><TbInfoCircle /><span>View details</span></Button>
            </a>
            <Button className={styles.locateBtn} onClick={locateEq} title="Locate earthquake on map"><FaMapPin /><span> Locate in Map</span></Button>
        </section>
      </main>
    </div>
  )
}