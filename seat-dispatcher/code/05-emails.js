// Takes the 'emails' pile from the Front Desk Brain
return ($input.first().json.emails || []).map(j => ({ json: j }));