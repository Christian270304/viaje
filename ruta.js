'use strict';
// Camino abierto con ambos extremos libres. Held-Karp para grupos pequeños.
function optimizar(d) {
  const n = d.length;
  const ids = Array.from({length:n}, (_, i) => i);
  if (n <= 14) {
    const total = 1 << n;
    const coste = new Float64Array(total*n).fill(Infinity);
    const previo = new Int8Array(total*n).fill(-1);
    for (const i of ids) coste[(1<<i)*n+i] = 0;
    for (let mask=1; mask<total; mask++) {
      for (const i of ids) {
        const base = coste[mask*n+i];
        if (!Number.isFinite(base)) continue;
        for (const j of ids) {
          if (mask & (1<<j)) continue;
          const k = (mask | (1<<j))*n+j;
          if (base+d[i][j] < coste[k]) {
            coste[k] = base+d[i][j];
            previo[k] = i;
          }
        }
      }
    }
    let mask = total-1;
    let fin = ids.reduce((a,b) => coste[mask*n+a] < coste[mask*n+b] ? a : b);
    const ruta = [];
    while (mask) {
      ruta.push(fin);
      const anterior = previo[mask*n+fin];
      mask ^= 1<<fin;
      fin = anterior;
    }
    return ruta.reverse();
  }
  // Vecino más cercano desde cada origen y mejora por inversión de segmentos.
  const largo = r => r.reduce((s,j,k) => k ? s+d[r[k-1]][j] : 0, 0);
  let mejor = ids;
  for (const inicio of ids) {
    const r = [inicio], resto = new Set(ids);
    resto.delete(inicio);
    while (resto.size) {
      const fila = d[r.at(-1)];
      const sig = [...resto].reduce((a,b) => fila[a]<fila[b] ? a : b);
      r.push(sig);
      resto.delete(sig);
    }
    if (largo(r)<largo(mejor)) mejor = r;
  }
  let cambio;
  do {
    cambio = false;
    for (let i=0;i<n-1;i++) for (let j=i+2;j<=n;j++) {
      const r = [...mejor.slice(0,i),...mejor.slice(i,j).reverse(),...mejor.slice(j)];
      if (largo(r)+0.01 < largo(mejor)) {
        mejor = r;
        cambio = true;
      }
    }
  } while (cambio);
  return mejor;
}

let mapa, capas, solicitud, proximaConsulta = 0;
const cacheRuta = new Map();
async function consultar(tipo, puntos, opciones, signal) {
  const coords = puntos.map(p => p.xy[1]+','+p.xy[0]).join(';');
  const url = 'https://routing.openstreetmap.de/routed-foot/'+tipo+'/v1/foot/'+coords+'?'+opciones;
  if (cacheRuta.has(url)) return cacheRuta.get(url);
  await new Promise(resolve => setTimeout(resolve, Math.max(0,proximaConsulta-Date.now())));
  signal.throwIfAborted();
  proximaConsulta = Date.now()+1100;
  const res = await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(12000)])});
  if (!res.ok) throw Error(res.status);
  const datos = await res.json();
  if (datos.code !== 'Ok') throw Error(datos.code);
  if (cacheRuta.size >= 24) cacheRuta.delete(cacheRuta.keys().next().value);
  cacheRuta.set(url,datos);
  return datos;
}

async function mostrarRuta(activas, subir, diario=false) {
  solicitud?.abort();
  const el = id => document.getElementById(id);
  const panel = el('ruta');
  panel.hidden = false;
  if (panel.hidden) return;
  solicitud = new AbortController();
  const {signal} = solicitud;
  const unicas = new Map();
  for (const a of activas) {
    a.paradas.forEach((xy,i) => {
      const nombre = a.id===3 ? ['Oceanogràfic','Museo de las Ciencias'][i] :
        a.id===31 ? ['La Marina · Veles e Vents','Playa de la Malvarrosa'][i] :
        a.id===28 ? 'El Palmar · La Albufera' : a.titulo;
      if (!unicas.has(String(xy))) unicas.set(String(xy),{xy,nombre,ids:[]});
      unicas.get(String(xy)).ids.push(a.id);
    });
  }
  const puntos = [...unicas.values()];
  const n = puntos.length;
  if (subir) panel.scrollIntoView({block:'start'});
  if (window.L && !mapa) {
    mapa = L.map('mapa',{scrollWheelZoom:false});
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
      maxZoom:19, attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · <a href="https://www.openstreetmap.org/fixthemap">Corregir mapa</a> · <a href="https://routing.openstreetmap.de/">OSRM / FOSSGIS</a>'
    }).addTo(mapa);
    capas = L.layerGroup().addTo(mapa);
    new ResizeObserver(()=>mapa.invalidateSize()).observe(el('mapa'));
  }
  if (!mapa) el('mapa').textContent = 'No se pudo cargar el mapa. Recarga la página para volver a intentarlo.';
  mapa?.invalidateSize();
  let orden = puntos;
  const invertir = el('invertir');
  invertir.hidden = diario || n<2;
  invertir.disabled = true;
  function pintar(estado, ruta, provisional=false) {
    if (signal.aborted) return;
    capas?.clearLayers();
    el('resumen').textContent = n===1 ? '1 parada' : n+' paradas'+(ruta ?
      ' · '+(ruta.distance/1000).toLocaleString('es-ES',{maximumFractionDigits:2})+' km · '+Math.ceil(ruta.duration/60)+' min a pie' : '');
    el('estado').textContent = estado;
    el('orden').replaceChildren();
    const vistos = new Set();
    const posiciones = orden.map(p=>p.xy);
    if (mapa && n) {
      const linea = ruta ? ruta.geometry.coordinates.map(([x,y])=>[y,x]) : posiciones;
      if (n>1 && !provisional) L.polyline(linea,{color:'#b91c1c',weight:4,dashArray:ruta?null:'6 9'}).addTo(capas);
      mapa.fitBounds([...posiciones,...linea],{padding:[35,40],maxZoom:17});
    }
    orden.forEach(({xy,nombre,ids},i)=>{
      for (const id of ids) if (!vistos.has(id)) {
        if (id>0) el('card-'+id).style.order = i;
        vistos.add(id);
      }
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.innerHTML = '<span class="numero-ruta">'+(i+1)+'</span>';
      btn.append(nombre);
      li.append(btn);
      el('orden').append(li);
      if (mapa) {
        const icon = L.divIcon({className:'numero-ruta',html:String(i+1),iconSize:[30,30]});
        const popup = document.createElement('strong');
        popup.textContent = (i+1)+'. '+nombre;
        const marker = L.marker(xy,{icon,title:nombre}).bindPopup(popup).addTo(capas);
        btn.onclick = () => {
          panel.scrollIntoView({block:'start'});
          mapa.setView(xy,18,{animate:false});
          marker.openPopup();
        };
      } else btn.onclick = ()=>el('card-'+ids[0]).scrollIntoView({block:'center'});
    });
  }
  if (!n) {
    pintar('Sin visitas en esta vista. Puedes explorar los supermercados del alojamiento.');
    mapa?.setView(hotel || [39.47,-0.376],14);
    return;
  }
  if (n===1) return pintar(diario?'Una visita prevista para este día.':'Añade otra parada para calcular el recorrido.');
  pintar('Calculando el orden a pie…',null,true);
  let aproximado = false;
  try {
    if (!diario) {
    const {distances} = await consultar('table',puntos,'annotations=distance',signal);
    if (distances.some(row=>!row.every(Number.isFinite))) throw Error('Sin conexión peatonal');
    orden = optimizar(distances).map(i=>puntos[i]);
    }
  } catch {
    if (signal.aborted) return;
    aproximado = true;
    const d = puntos.map(a=>puntos.map(b=>Math.hypot(a.xy[0]-b.xy[0],.772*(a.xy[1]-b.xy[1]))));
    orden = optimizar(d).map(i=>puntos[i]);
  }
  async function trazar() {
    if (signal.aborted) return;
    invertir.disabled = true;
    pintar('Trazando el recorrido por calles…');
    try {
      const datos = await consultar('route',orden,'overview=full&geometries=geojson&steps=false',signal);
      const ruta = datos.routes[0];
      pintar((aproximado?'Orden aproximado. ':'')+'Tiempo de caminata sin visitas.'+
        (ruta.distance>15000?' Recorrido largo. Considera usar transporte en los tramos más alejados.':''),ruta);
    } catch {
      pintar('Trazado orientativo en línea recta. No se pudo cargar el recorrido por calles.');
    }
    if (!signal.aborted) invertir.disabled = false;
  }
  if (signal.aborted) return;
  invertir.onclick = () => { orden.reverse(); trazar(); };
  await trazar();
}

