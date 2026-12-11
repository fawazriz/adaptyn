import Link from "next/link"
import Image from "next/image"
import styles from "@/app/landing.module.css"

export function LandingBrand() {
  return (
    <Link href="/" className={styles.brand}>
      <Image
        src="/adaptyn-logo.svg"
        alt=""
        width={28}
        height={28}
        className={styles.brandMark}
      />
      Adaptyn
    </Link>
  )
}
