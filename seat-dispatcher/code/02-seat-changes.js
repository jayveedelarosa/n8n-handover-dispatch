// Takes the 'seats' pile from the Front Desk Brain
return ($input.first().json.seats || []).map(j => ({ json: j }));