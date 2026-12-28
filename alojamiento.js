// Cambia solo esta línea por la calle, número y ciudad del alojamiento.
// Si publicas el proyecto, la dirección también será pública.
const DIRECCION_ALOJAMIENTO = "Calle de Carolina Álvarez 5, Valencia, España"; // Ejemplo: "Calle de la Paz 10, Valencia, España"

let capaTiendas, versionCompras=0, siguienteBusqueda=0;
function prepararCompras(guardar) {
  const id=x=>document.getElementById(x);
  const version=++versionCompras;
  capaTiendas?.remove();
  const campo=id('direccion'), resultados=id('resultados'), lista=id('listaTiendas');
  lista.replaceChildren();
  resultados.replaceChildren();
  const nueva=!!DIRECCION_ALOJAMIENTO && localStorage.getItem('configCasa')!==DIRECCION_ALOJAMIENTO;
  campo.value=nueva?DIRECCION_ALOJAMIENTO:localStorage.getItem('direccionElegida')||'';
  id('verTiendas').hidden=!hotel;
  async function buscar(auto) {
    const texto=campo.value.trim();
    if (!texto || Date.now()<siguienteBusqueda) return;
    siguienteBusqueda=Date.now()+1200;
    resultados.textContent='Buscando dirección…';
    try {
      const q=/val[eè]ncia/i.test(texto)?texto:texto+', Valencia';
      const params=new URLSearchParams({q,format:'jsonv2',countrycodes:'es',limit:'5',viewbox:'-0.48,39.55,-0.30,39.40',bounded:'1'});
      const res=await fetch('https://nominatim.openstreetmap.org/search?'+params,{signal:AbortSignal.timeout(10000)});
      if (!res.ok) throw Error();
      const filas=await res.json();
      if(version!==versionCompras)return;
      resultados.textContent=filas.length?'Elige el alojamiento · © OpenStreetMap':'Sin coincidencias. Prueba otra calle o marca el hotel en el mapa.';
      for(const f of filas) {
        const elegir=()=>{
          localStorage.setItem('configCasa',DIRECCION_ALOJAMIENTO);
          guardar([+f.lat,+f.lon],f.display_name);
        };
        if(auto && filas.length===1)return elegir();
        const b=document.createElement('button');
        b.type='button';
        b.className='block text-left underline py-2';
        b.textContent=f.display_name;
        b.onclick=elegir;
        resultados.append(b);
      }
    } catch {
      if(version===versionCompras) resultados.textContent='No se pudo buscar. Marca el hotel directamente en el mapa.';
    }
  }
  id('buscarCasa').onsubmit=e=>{e.preventDefault();buscar(false)};
  if(nueva)buscar(true);
  if(!hotel)return;
  fetch('./supermercados.json').then(r=>r.json()).then(({tiendas,fecha})=>{
    if(version!==versionCompras)return;
    const cerca=tiendas.map(([lat,lon,nombre,calle])=>({
      xy:[lat,lon],nombre,calle,m:Math.round(Math.hypot((lat-hotel[0])*111000,(lon-hotel[1])*86000))
    })).filter(t=>t.m<=1500).sort((a,b)=>a.m-b.m).slice(0,6);
    lista.textContent=cerca.length?'Hasta 6 tiendas a 1,5 km en línea recta · © OpenStreetMap · '+fecha.slice(0,10):'Sin tiendas registradas a menos de 1,5 km.';
    id('verTiendas').hidden=!mapa || !cerca.length;
    if(mapa)capaTiendas=L.layerGroup().addTo(mapa);
    function enfocar(){
      id('ruta').scrollIntoView({block:'start'});
      mapa.fitBounds([hotel,...cerca.map(t=>t.xy)],{padding:[40,45],maxZoom:17});
    }
    id('verTiendas').onclick=enfocar;
    cerca.forEach(t=>{
      const fila=document.createElement('div'),b=document.createElement('button'),a=document.createElement('a');
      fila.className='flex justify-between gap-2 py-2 border-b border-emerald-100';
      b.className='text-left font-bold';
      b.textContent=[t.nombre,t.calle,t.m+' m'].filter(Boolean).join(' · ');
      a.href='https://www.google.com/maps/dir/?api=1&origin='+hotel.join(',')+'&destination='+t.xy.join(',')+'&travelmode=walking';
      a.target='_blank';a.rel='noopener noreferrer';a.textContent='Ir ↗';a.className='underline shrink-0';
      fila.append(b,a);lista.append(fila);
      if(!mapa)return;
      const icon=L.divIcon({className:'tienda',html:'<span style="display:block;background:#047857;border:2px solid white;border-radius:50%;text-align:center;line-height:24px">🛒</span>',iconSize:[28,28]});
      const popup=document.createElement('div');
      popup.append(b.textContent,' ',a.cloneNode(true));
      const pin=L.marker(t.xy,{icon,title:t.nombre,zIndexOffset:-500}).bindPopup(popup).addTo(capaTiendas);
      b.onclick=()=>{enfocar();pin.openPopup()};
    });
  }).catch(()=>{lista.textContent='No se pudo cargar el catálogo de supermercados.'});
}
