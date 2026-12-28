'use strict';
const diasViaje = ['29 dic','30 dic','31 dic','1 ene','2 ene'];
const minutosVisita = [0,210,180,330,45,120,60,45,30,30,60,30,45,60,90,90,60,60,75,45,45,45,45,60,45,60,60,45,60,60,150,90];
const reloj = m => [Math.floor(m/60),m%60].map(x=>String(x).padStart(2,'0')).join(':');

// Franjas propuestas, en minutos locales. El catálogo no contiene horarios completos.
function franja(a,dia) {
  const id = a.id;
  if (dia===3 && (!a.abierto1Ene || id===18)) return null;
  if (dia===2 && [13,16,23].includes(id)) return null;
  let desde=600, hasta=1080;
  if ([24,26,31].includes(id)) [desde,hasta]=[480,1260];
  if (id===25) [desde,hasta]=[450,1230];
  if (id===21) [desde,hasta]=[450,900];
  if (id===22 || id===29) hasta=1260;
  if (id===28) [desde,hasta]=[960,1080];
  if (id===2 || id===4) hasta=1020;
  if (dia===2) {
    if ([1,3].includes(id)) hasta=960;
    if ([5,6,7,8,9,10,11,12,14,15,17,19,20,30].includes(id)) hasta=840;
  }
  if (dia===3) {
    if ([1,3,5,6,22].includes(id)) desde=720;
    if (id===2) desde=660;
    if ([29,30].includes(id)) desde=960;
  }
  return [desde,hasta];
}
function traslado(a,b) {
  if (!a) return 0;
  const km = Math.hypot((a[0]-b[0])*111,(a[1]-b[1])*86);
  return Math.max(5,Math.ceil(km*17/5)*5);
}
function distribuir(lista, inicio, ultimo, fin, compra, origen) {
  const combinada = lista.some(a=>a.id===3);
  const resto = lista.filter(a=>!combinada || ![1,5].includes(a.id));
  const dias = [];
  for (let d=0; d<=ultimo; d++) {
    const eventos=[];
    dias.push(eventos);
    let cursor = d===0 ? inicio : 570;
    let posicion = origen;
    const limite = d===ultimo ? fin : 1260;
    if (!d && compra && cursor+30<=limite) {
      eventos.push({titulo:'Compra en el supermercado',inicio:cursor,fin:cursor+30});
      cursor+=30;
    }
    while (resto.length) {
      const candidatos=[];
      for (const a of resto) {
        const horario=franja(a,d);
        if (!horario) continue;
        const viaje=traslado(posicion,a.paradas[0]);
        let comienzo=Math.max(cursor+viaje,horario[0]);
        const duracion=minutosVisita[a.id];
        if (d && comienzo<900 && comienzo+duracion>840 && duracion<=180 && horario[1]>900) comienzo=900;
        const final=comienzo+duracion;
        if (final>Math.min(limite,horario[1])) continue;
        const prioridad=comienzo-cursor + (horario[1]-final)*0.07;
        candidatos.push({a,inicio:comienzo,fin:final,viaje,prioridad});
      }
      if (!candidatos.length) break;
      const visita=candidatos.sort((a,b)=>a.prioridad-b.prioridad)[0];
      eventos.push({...visita,titulo:visita.a.titulo});
      cursor=visita.fin;
      posicion=visita.a.paradas.at(-1);
      resto.splice(resto.indexOf(visita.a),1);
    }
  }
  return {dias,resto};
}
let general=true, diaActual=0, pinHotel, elegirHotel;
let hotel = JSON.parse(localStorage.getItem('valencia-hotel') || 'null');
function actualizarPlan(activo,lista,subir=false) {
  const el=id=>document.getElementById(id);
  const panel=el('plan');
  panel.hidden=!activo;
  if (mapa && elegirHotel) {
    mapa.off('click',elegirHotel);
    mapa.getContainer().style.cursor='';
  }
  if (!activo) {
    solicitud?.abort();
    el('ruta').hidden=true;
    general=true;
    return;
  }
  function guardarHotel(xy,nombre="") { localStorage.setItem("configCasa",DIRECCION_ALOJAMIENTO);
    localStorage.setItem("direccionElegida",nombre);
    hotel=xy;
    localStorage.setItem('valencia-hotel',JSON.stringify(hotel));
    actualizarPlan(true,lista);
    panel.scrollIntoView({block:'center'});
  }
  pinHotel?.remove();
  el('marcarHotel').hidden=!window.L;
  el('borrarHotel').hidden=el('cercaHotel').hidden=!hotel;
  el('borrarHotel').onclick=()=>guardarHotel(null);
  el('avisoHotel').textContent=hotel?'Cada día empieza en el hotel. El mapa general conserva la ruta de visitas.':'Sin hotel, el día comienza en la primera visita.';

  if (hotel) {
    el('cercaHotel').href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent('supermercados cerca de '+hotel.join(','));

  }
  el('marcarHotel').onclick=()=>{
    el('ruta').scrollIntoView({block:'start'});
    mapa.setView(hotel || [39.47,-0.376],13);
    mapa.getContainer().style.cursor='crosshair';
    L.popup().setLatLng(mapa.getCenter()).setContent('Toca el mapa donde está tu hotel').openOn(mapa);
    elegirHotel=e=>{
      mapa.closePopup();
      guardarHotel([e.latlng.lat,e.latlng.lng]);
    };
    mapa.once('click',elegirHotel);
  };
  const campos=['inicio29','ultimo','finViaje','super'];
  const clave='valencia-plan-v1';
  if (!panel.dataset.iniciado) {
    const datos=JSON.parse(localStorage.getItem(clave)||'{}');
    if (datos.finViaje==='18:00' && !datos.version) datos.finViaje='15:00';
    for (const id of campos) if (datos[id]!=null) el(id)[id==='super'?'checked':'value']=datos[id];
    panel.dataset.iniciado='1';
  }
  function dibujar(){
    const valores=Object.fromEntries(campos.map(id=>[id,id==='super'?el(id).checked:el(id).value]));
    localStorage.setItem(clave,JSON.stringify({...valores,version:2}));
    const [hora,min]=valores.finViaje.split(':').map(Number);
    const fin=hora*60+min;
    const ultimo=Number(valores.ultimo);
    const inicio=Number(valores.inicio29);
    const agenda=el('agenda');
    el('dias').replaceChildren();
    agenda.replaceChildren();
    el('pendientes').textContent='';
    if (!Number.isFinite(fin) || fin<=(ultimo ? 570 : inicio+(valores.super?30:0))) {
      el('vistas').replaceChildren();
      mostrarRuta(lista,false);
      agenda.textContent='Elige una hora de fin posterior al inicio del último día.';
      return;
    }
    const automatico=distribuir(lista,inicio,ultimo,fin,valores.super,hotel);
    const claveOrden='valencia-orden-v1';
    const guardado=JSON.parse(localStorage.getItem(claveOrden)||'null');
    const disponibles=new Map([...automatico.resto,...automatico.dias.flatMap(d=>d.filter(v=>v.a).map(v=>v.a))].map(a=>[a.id,a]));
    const orden=automatico.dias.map((dia,i)=>guardado
      ? (guardado[i]||[]).filter(id=>disponibles.has(id))
      : dia.filter(v=>v.a).map(v=>v.a.id));
    const asignadas=new Set(orden.flat());
    const resto=[...disponibles.values()].filter(a=>!asignadas.has(a.id));
    const dias=guardado ? orden.map((ids,d)=>{
      const eventos=automatico.dias[d].filter(v=>!v.a);
      let cursor=d ? 570 : inicio+(valores.super?30:0);
      let origen=hotel;
      for(const id of ids){
        const a=disponibles.get(id);
        const viaje=traslado(origen,a.paradas[0]);
        const horario=franja(a,d);
        const comienzo=Math.max(cursor+viaje,horario?.[0]??0);
        const final=comienzo+minutosVisita[id];
        const avisos=[];
        if(!horario) avisos.push('Cierre previsto o apertura sin confirmar');
        else if(final>horario[1]) avisos.push('Fuera del horario previsto');
        if(final>(d===ultimo?fin:1260)) avisos.push('Supera el fin del día');
        eventos.push({a,titulo:a.titulo,viaje,inicio:comienzo,fin:final,aviso:avisos.join(' · ')});
        cursor=final;
        origen=a.paradas.at(-1);
      }
      return eventos;
    }) : automatico.dias;
    function guardarOrden(d){
      localStorage.setItem(claveOrden,JSON.stringify(orden));
      cambiar(d,false);
    }
    function controles(a,d){
      const grupo=document.createElement('div');
      grupo.className='flex flex-wrap gap-1 mt-2 items-center text-xs';
      if(d>=0){
        const ids=orden[d], i=ids.indexOf(a.id);
        for(const paso of [-1,1]){
          const boton=document.createElement('button');
          boton.type='button';
          boton.textContent=paso<0?'↑ Subir':'↓ Bajar';
          boton.className='rounded-lg bg-slate-100 p-2 font-bold disabled:opacity-40';
          boton.disabled=i+paso<0 || i+paso>=ids.length;
          boton.onclick=()=>{
            [ids[i],ids[i+paso]]=[ids[i+paso],ids[i]];
            guardarOrden(d);
          };
          grupo.append(boton);
        }
      }
      const destino=document.createElement('select');
      destino.setAttribute('aria-label','Mover '+a.titulo);
      destino.add(new Option(d<0?'Asignar día':'Mover a…',''));
      dias.forEach((_,i)=>{if(i!==d) destino.add(new Option(diasViaje[i],i))});
      if(d>=0) destino.add(new Option('Sin asignar',-1));
      destino.onchange=()=>{
        if(destino.value==='')return;
        const nuevo=Number(destino.value);
        if(d>=0)orden[d]=orden[d].filter(id=>id!==a.id);
        if(nuevo>=0)orden[nuevo].push(a.id);
        guardarOrden(nuevo>=0?nuevo:d);
      };
      grupo.append(destino);
      return grupo;
    }
    diaActual=Math.min(diaActual,ultimo);
    const visitas=dias[diaActual].filter(v=>v.a).map(v=>v.a);
    if (hotel && visitas.length) visitas.unshift({id:-1,titulo:'Hotel',paradas:[hotel]});
    mostrarRuta(general?lista:visitas,subir,!general);
    subir=false;
    pinHotel?.remove();
    if (hotel && mapa && (general || !visitas.length)) pinHotel=L.marker(hotel,{title:'Hotel'}).bindPopup('Hotel').addTo(mapa);
    el('vistas').replaceChildren();
    function cambiar(i,arriba) {
      general=i<0;
      if (!general) diaActual=i;
      subir=arriba;
      dibujar();
    }
    ['General',...diasViaje.slice(0,ultimo+1)].forEach((nombre,k)=>{
      const boton=document.createElement('button');
      boton.textContent=nombre;
      boton.setAttribute('aria-pressed',String(general?k===0:k===diaActual+1));
      boton.onclick=()=>cambiar(k-1,false);
      el('vistas').append(boton);
    });
    dias.forEach((eventos,i)=>{
      const b=document.createElement('button');
      b.type='button';
      b.textContent=diasViaje[i]+' · '+eventos.length;
      b.setAttribute('aria-pressed',String(i===diaActual));
      b.onclick=()=>cambiar(i,false);
      el('dias').append(b);
    });
    if(guardado){
      const auto=document.createElement('button');
      auto.className='text-xs font-bold underline py-3';
      auto.textContent='Restaurar itinerario automático';
      auto.onclick=()=>{
        if(!confirm('¿Descartar el orden manual y volver a distribuir las visitas?'))return;
        localStorage.removeItem(claveOrden);
        dibujar();
      };
      agenda.append(auto);
    }
    if (!dias[diaActual].length) agenda.append(lista.length?'Tiempo libre · No hay visitas asignadas a esta franja.':'Añade actividades para distribuirlas por días.');
    dias[diaActual].forEach(v=>{
      const fila=document.createElement('article');
      const t=document.createElement('time');
      t.textContent=reloj(v.inicio)+'–'+reloj(v.fin);
      const info=document.createElement('div');
      const nombre=document.createElement('strong');
      nombre.textContent=v.titulo;
      info.append(nombre);
      const detalle=document.createElement('small');
      detalle.textContent=v.a ? (v.viaje ? '≈ '+v.viaje+' min a pie hasta aquí · ' : '')+ (diaActual===3 ? v.a.badgeNavidad : (v.fin-v.inicio)+' min de visita') : 'Elige una tienda cercana y comprueba su horario.';
      info.append(detalle);
      if(v.aviso){
        const alerta=document.createElement('p');
        alerta.className='text-xs text-red-700 font-bold mt-1';
        alerta.textContent='⚠ '+v.aviso;
        info.append(alerta);
      }
      if(v.a)info.append(controles(v.a,diaActual));
      fila.append(t,info);
      agenda.append(fila);
    });
    if(resto.length){
      el('pendientes').textContent='Visitas sin asignar';
      for(const a of resto){
        const fila=document.createElement('div');
        fila.className='border-t py-2';
        fila.append(a.titulo,controles(a,-1));
        el('pendientes').append(fila);
      }
    }
  }
  campos.forEach(id=>el(id).onchange=dibujar);
  dibujar();
  prepararCompras(guardarHotel);
}



