const ESPN = { GSW: "gs", NOP: "no", NYK: "ny", SAS: "sa", UTA: "utah", WAS: "wsh" };

const NFL_ESPN = { JAC: "jax", WAS: "wsh", LA: "lar" };

export const TeamLogo = ({ team, size = 16, light, sport = "nba" }) => (
  <img
    src={sport === "nfl" ? `https://a.espncdn.com/i/teamlogos/nfl/500/${NFL_ESPN[team] || team.toLowerCase()}.png`
      : `https://a.espncdn.com/i/teamlogos/nba/${light ? "500" : "500-dark"}/${ESPN[team] || team.toLowerCase()}.png`}
    alt=""
    width={size}
    height={size}
    loading="lazy"
    className="inline-block object-contain shrink-0"
    onError={(e) => { e.currentTarget.style.visibility = "hidden"; }}
  />
);

// "26OCT29CLEATL" -> CLE vs ATL with logos
export const GameLabel = ({ code, size, teams, sport }) => {
  const [away, home] = teams || [code.slice(-6, -3), code.slice(-3)];
  return (
    <span className="inline-flex items-center gap-1.5">
      <TeamLogo team={away} size={size} sport={sport} />{away}
      <span className="text-slate-500 font-normal">vs</span>
      <TeamLogo team={home} size={size} sport={sport} />{home}
    </span>
  );
};
