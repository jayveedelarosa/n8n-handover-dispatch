// Takes the 'logs' pile from the Front Desk Brain
return ($input.first().json.logs || []).map(j => ({ json: j }));