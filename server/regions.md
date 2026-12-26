# Offline country lookup

This product includes GeoLite data created by MaxMind, available from http://maxmind.com/

`createRegions('/usr/share/GeoIP')` reads the host's `GeoIP.dat` and `GeoIPv6.dat` into memory at startup. Set `FALCON_GEOIP` to use another directory. Pass the server's verified client IP literal to the returned function. It performs no DNS or network requests and accepts no headers. IPv4-mapped IPv6 addresses use the IPv4 database.

The result is a two-letter ISO country code. `XX` means unknown, including private addresses, invalid input and missing database coverage. The function's `ipv4` and `ipv6` flags indicate which tables loaded. A missing file disables that address family. An unreadable file or invalid format fails initialization.

The playtest host already has Ubuntu's `geoip-database` package, version `20240403-1ubuntu1`. Its country data is dated April 2, 2024. Network locations can change, and VPNs can report a different country. Treat matches as estimates. Restart the service after updating the tables. The reader supports the package's legacy country DAT editions 1 and 12 with node-count footers. MMDB and CSV files use other formats.

Keep these files outside the public site. The game does not bundle them. Retain the package's licensing information at `/usr/share/doc/geoip-database/copyright`. The [MaxMind format reference](https://github.com/maxmind/geoip-api-c/blob/main/libGeoIP/GeoIP.c) documents the country ID ordering.
